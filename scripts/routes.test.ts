import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const ROOT = dirname(import.meta.dirname)
const LIST = 'route-list.yaml'

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

// A clean environment keeps the GIT_DIR of a git hook away from the real repo.
const run = (cwd: string, command: string, args: string[]) => {
  const { status, stderr, stdout } = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { HOME: cwd, PATH: '/usr/bin:/bin' },
  })

  return { output: `${stdout}${stderr}`, status }
}

const git = (cwd: string, args: string[]): string => {
  const result = run(cwd, 'git', args)

  expect(result).toMatchObject({ status: 0 })

  return result.output
}

// A copy of this repository with no folder bundle/ and no folder scripts/bundle/.
const copyWithNoBundle = (): string => {
  const copy = mkdtempSync(join(tmpdir(), 'no-bundle-'))
  const files = git(ROOT, [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
  ])
    .trim()
    .split('\n')
    .filter((path) => !/^(?:scripts\/)?bundle\//u.test(path))

  folders.push(copy)

  for (const path of files) {
    cpSync(join(ROOT, path), join(copy, path))
  }

  symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'))
  git(copy, ['init', '--quiet', '--initial-branch=main'])
  git(copy, ['config', 'user.email', 'gate@example.com'])
  git(copy, ['config', 'user.name', 'gate'])
  git(copy, ['config', 'commit.gpgsign', 'false'])
  git(copy, ['add', '--all'])
  git(copy, ['commit', '--quiet', '--message', 'first'])

  return copy
}

describe('a repository with no bundle file', { timeout: 30_000 }, () => {
  it.each(['timing', 'exposure'])(
    'passes the %s policy check, and the check names a new route with no record',
    (pipeline) => {
      const copy = copyWithNoBundle()
      const check = () =>
        run(copy, process.execPath, [`scripts/${pipeline}.ts`, 'policy'])

      expect(check()).toMatchObject({ status: 0 })

      appendFileSync(join(copy, LIST), '- path: /about\n')

      const after = check()

      expect(after.status).toBe(1)
      expect(after.output).toContain(
        `the route /about is in ${LIST} and has no record in routes`,
      )
    },
  )

  it.each([
    ['holds no route', '# no route\n', 'route-list.yaml holds no route'],
    [
      'holds a path two times',
      '- path: /\n- path: /\n',
      'route-list.yaml holds a path two times',
    ],
    [
      'holds a path with no first slash',
      '- path: about\n',
      'each path of route-list.yaml must start with /',
    ],
  ])('fails the timing policy check when the list %s', (_, list, reason) => {
    const copy = copyWithNoBundle()

    writeFileSync(join(copy, LIST), list)

    const { output, status } = run(copy, process.execPath, [
      'scripts/timing.ts',
      'policy',
    ])

    expect(status).toBe(1)
    expect(output).toContain(reason)
  })
})
