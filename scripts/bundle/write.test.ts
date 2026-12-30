import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseDocument, parse as parseYaml } from 'yaml'

type Route = {
  budget: { css: number; js: number; loaded: number; total: number }
  page?: string
  path: string
  stage: string
}

const ROOT = join(import.meta.dirname, '../..')
const LIMITS = 'bundle/policy.yaml'
const BUDGET = { css: 10_240, js: 153_600, loaded: 629_145, total: 629_145 }
const SLACK_BYTES = 16_384

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

// A site with the pages home and about, and the real policy with these routes and this slack.
const siteWith = (
  routes: Array<Omit<Route, 'budget'>>,
  slackBytes = SLACK_BYTES,
): string => {
  // The module ids of a build are real paths, so the folder must be one too.
  const site = realpathSync(mkdtempSync(join(tmpdir(), 'bundle-write-')))
  const policy = parseDocument(readFileSync(join(ROOT, LIMITS), 'utf8'))

  folders.push(site)
  policy.setIn(['stage', 'slack_bytes'], slackBytes)
  policy.set(
    'routes',
    routes.map((route) => ({
      ...route,
      budget: { ...BUDGET },
      owner: 'RobertoSpa',
    })),
  )

  const files = {
    'index.html': '<script type="module" src="/src/app/main.ts"></script>',
    [LIMITS]: policy.toString(),
    'package.json': '{ "type": "module" }',
    'src/app/main.ts':
      "void import('../pages/home/home.ts')\nvoid import('../pages/about/about.ts')\n",
    'src/pages/about/about.ts': "document.title = 'about'\n",
    'src/pages/home/home.ts': "document.title = 'home'\n",
    'vite.config.ts': `import { bundleBuild } from '${ROOT}/scripts/build.ts'\nimport { bundleModules } from '${ROOT}/scripts/bundle/viteBuild.ts'\nexport default { build: bundleBuild(), plugins: [bundleModules()] }\n`,
  }

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(site, path)), { recursive: true })
    writeFileSync(join(site, path), text)
  }

  symlinkSync(join(ROOT, 'node_modules'), join(site, 'node_modules'))

  return site
}

// Runs pnpm bundle:write in the site, and gives its output and the routes that it wrote.
const bundleWrite = (site: string): { output: string; routes: Route[] } => {
  const { status, stderr, stdout } = spawnSync(
    process.execPath,
    [join(ROOT, 'scripts/bundle.ts'), 'write'],
    { cwd: site, encoding: 'utf8' },
  )

  expect(status, `${stdout}${stderr}`).toBe(0)

  const { routes } = parseYaml(readFileSync(join(site, LIMITS), 'utf8')) as {
    routes: Route[]
  }

  return { output: stdout, routes }
}

describe('pnpm bundle:write', { timeout: 30_000 }, () => {
  it('moves the one shipped page from the stage estimate to the stage measured', () => {
    const site = siteWith([{ page: 'home', path: '/', stage: 'estimate' }])
    const { output, routes } = bundleWrite(site)

    expect(routes.map((route) => route.stage)).toStrictEqual(['measured'])
    expect(output).toContain('/ goes from the stage estimate to measured')
  })

  it('moves only the first shipped page, also after a second run', () => {
    const site = siteWith([
      { path: '/shell', stage: 'estimate' },
      { page: 'home', path: '/', stage: 'analysis' },
      { page: 'about', path: '/about', stage: 'estimate' },
    ])

    bundleWrite(site)

    const { output, routes } = bundleWrite(site)

    expect(routes.map((route) => route.stage)).toStrictEqual([
      'estimate',
      'measured',
      'estimate',
    ])
    expect(routes.at(0)?.budget).toStrictEqual(BUDGET)
    expect(routes.at(2)?.budget).toStrictEqual(BUDGET)
    expect(output).toContain('no budget gets smaller')
  })

  it('moves no page when a later page is at the stage released', () => {
    const site = siteWith([
      { page: 'home', path: '/', stage: 'estimate' },
      { page: 'about', path: '/about', stage: 'released' },
    ])

    expect(bundleWrite(site).routes.map((route) => route.stage)).toStrictEqual([
      'estimate',
      'released',
    ])
  })

  it('keeps a route with no page at the stage estimate', () => {
    const { output, routes } = bundleWrite(
      siteWith([{ path: '/', stage: 'estimate' }]),
    )

    expect(routes.map((route) => route.stage)).toStrictEqual(['estimate'])
    expect(output).toContain('no budget gets smaller')
  })

  it('leaves stage.slack_bytes of room above the build size', () => {
    const routes = [{ page: 'home', path: '/', stage: 'estimate' }]
    const full = bundleWrite(siteWith(routes, 0)).routes.at(0)?.budget
    const roomy = bundleWrite(siteWith(routes, 2_049)).routes.at(0)?.budget

    expect(full?.js).toBeGreaterThan(0)
    expect(Number(roomy?.js) - Number(full?.js)).toBe(2_049)
    expect(Number(roomy?.total) - Number(full?.total)).toBe(2_049)
  })

  it('names the source of each number that it writes, and keeps the other comments', () => {
    const site = siteWith([{ page: 'home', path: '/', stage: 'estimate' }])
    const path = join(site, LIMITS)

    writeFileSync(
      path,
      readFileSync(path, 'utf8').replace(
        /budget:\n\s+css: 10240\n\s+js: 153600/u,
        'budget:\n      # Half of the CSS ceiling.\n      css: 100\n      # Half of the script ceiling.\n      js: 153600',
      ),
    )
    bundleWrite(site)

    const written = readFileSync(path, 'utf8')

    expect(written).toContain('# Half of the CSS ceiling.\n      css: 100\n')
    expect(written).toMatch(
      /# The build size plus stage\.slack_bytes, from pnpm bundle:write\.\n {6}js: \d+\n/u,
    )
    expect(written).not.toContain('Half of the script ceiling')
  })
})
