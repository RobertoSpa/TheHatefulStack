import { POLICY_PATHS } from './policies.ts'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'prepr.ts')
const PUSH_HOOK = join(import.meta.dirname, '../.githooks/pre-push')
const SYSTEM_PATH = '/usr/bin:/bin'
const LIMITS = Object.values(POLICY_PATHS).slice(0, 1).join('')
const COMMANDS = [
  'pnpm bundle:write',
  'pnpm build:dist',
  'mise exec -- pnpm limits',
  'mise exec -- pnpm security',
  'pnpm a11y',
  'pnpm resilience policy routes',
  'pnpm bundle',
  'pnpm timing policy',
  'pnpm exposure policy data adapters',
  'pnpm test:visual',
  'pnpm test:mutation --allowEmpty',
]

type Run = { commands: string[]; lines: string[]; status: null | number }

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

const write = (repo: string, path: string, text: string): void => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}

const git = (repo: string, ...args: string[]): void => {
  // A clean environment keeps the GIT_DIR of a git hook away from the real repo.
  const result = spawnSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    env: { HOME: repo, PATH: SYSTEM_PATH },
  })

  expect(result.status).toBe(0)
}

const cleanRepo = (): string => {
  const repo = mkdtempSync(join(tmpdir(), 'prepr-'))

  folders.push(repo)
  git(repo, 'init', '--quiet')
  git(repo, 'config', 'user.email', 'gate@example.com')
  git(repo, 'config', 'user.name', 'gate')
  git(repo, 'config', 'commit.gpgsign', 'false')
  write(repo, LIMITS, 'js: 500\n')
  git(repo, 'add', '--all')
  git(repo, 'commit', '--quiet', '--message', 'first')

  return repo
}

// The two stubs write each call to a log. Then they run the bash line of the test.
const prepr = (repo: string, behavior = ''): Run => {
  const log = join(repo, '.git/commands.log')

  for (const tool of ['pnpm', 'mise']) {
    const path = join('.git/bin', tool)

    write(
      repo,
      path,
      `#!/usr/bin/env bash\ncommand="${tool} $*"\necho "$command" >> '${log}'\n${behavior}\n`,
    )
    chmodSync(join(repo, path), 0o755)
  }

  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: repo,
    encoding: 'utf8',
    env: { PATH: `${join(repo, '.git/bin')}:${SYSTEM_PATH}` },
  })

  return {
    commands: readFileSync(log, 'utf8').trim().split('\n'),
    lines: result.stdout.trimEnd().split('\n'),
    status: result.status,
  }
}

describe('prepr', () => {
  it('runs each step in sequence and exits with 0 on a clean branch', () => {
    const run = prepr(cleanRepo())

    expect(run.commands).toStrictEqual(COMMANDS)
    expect(run.lines.at(-1)).toBe('no policy file changed')
    expect(run.status).toBe(0)
  })

  it('prints the duration of each step', () => {
    const { lines } = prepr(cleanRepo())

    expect(
      lines
        .filter((line) => /^go {4}.+ \(\d+\.\d s\)$/u.test(line))
        .map((line) => line.replace(/^go {4}(.+) \(.+\)$/u, '$1')),
    ).toStrictEqual(COMMANDS)
  })

  it('names the limits file in the last line and exits with 1 when a limit got smaller', () => {
    const run = prepr(
      cleanRepo(),
      `if [ "$command" = 'pnpm build:dist' ]; then echo 'js: 400' > ${LIMITS}; fi`,
    )

    expect(run.commands).toStrictEqual(COMMANDS)
    expect(run.lines.at(-1)).toBe(`${LIMITS} changed. Do: Commit ${LIMITS}.`)
    expect(run.status).toBe(1)
  })

  it('exits with 1 again while the smaller limit has no commit', () => {
    const repo = cleanRepo()

    write(repo, LIMITS, 'js: 400\n')

    expect(prepr(repo).status).toBe(1)
  })

  it('stops at the first failed step and still names the changed limits file last', () => {
    const run = prepr(
      cleanRepo(),
      `case "$command" in
  'pnpm build:dist') echo 'js: 400' > ${LIMITS} ;;
  'pnpm test:visual') exit 3 ;;
esac`,
    )

    expect(run.commands).toStrictEqual(COMMANDS.slice(0, -1))
    expect(run.lines.at(-2)).toMatch(
      /^no-go pnpm test:visual exited with 3 \(\d+\.\d s\)$/u,
    )
    expect(run.lines.at(-1)).toBe(`${LIMITS} changed. Do: Commit ${LIMITS}.`)
    expect(run.status).toBe(1)
  })

  it('exits with 1 when the mutation run, the last step, fails', () => {
    const run = prepr(
      cleanRepo(),
      `if [ "$command" = 'pnpm test:mutation --allowEmpty' ]; then exit 1; fi`,
    )

    expect(run.commands).toStrictEqual(COMMANDS)
    expect(run.status).toBe(1)
  })

  it('exits with 1 when a signal ends a step', () => {
    const run = prepr(
      cleanRepo(),
      `if [ "$command" = 'pnpm build:dist' ]; then kill -KILL $$; fi`,
    )

    expect(run.lines.at(-2)).toContain('no-go pnpm build:dist ended by SIGKILL')
    expect(run.status).toBe(1)
  })
})

describe('the push hook', () => {
  it.each([
    { preprStatus: 0, pushStatus: 0 },
    { preprStatus: 1, pushStatus: 1 },
  ])(
    'exits with $pushStatus when prepr exits with $preprStatus',
    ({ preprStatus, pushStatus }) => {
      const repo = cleanRepo()

      write(
        repo,
        '.git/bin/pnpm',
        `#!/usr/bin/env bash\necho "pnpm $*"\nexit ${preprStatus}\n`,
      )
      chmodSync(join(repo, '.git/bin/pnpm'), 0o755)

      const result = spawnSync('bash', [PUSH_HOOK], {
        cwd: repo,
        encoding: 'utf8',
        env: {
          HOME: join(repo, '.git'),
          PATH: `${join(repo, '.git/bin')}:${SYSTEM_PATH}`,
        },
        input: '',
      })

      expect(result.stdout).toBe('pnpm --silent prepr\n')
      expect(result.status).toBe(pushStatus)
    },
  )
})
