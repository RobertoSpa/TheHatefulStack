import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'repeatChangedTests.sh')
// The script finds git, sed, and sort here, and pnpm only in the stub folder.
const SYSTEM_PATH = '/usr/bin:/bin'
const RUN =
  'exec vitest run --sequence.shuffle --project client --project server --passWithNoTests'

type Gate = { runs: string[]; status: number; stdout: string }

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

const git = (repo: string, ...args: string[]): void => {
  // A clean environment keeps the GIT_DIR of a git hook away from the real repo.
  const result = spawnSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    env: { HOME: repo, PATH: SYSTEM_PATH },
  })

  expect(result.status).toBe(0)
}

const write = (repo: string, path: string, text: string): void => {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}

// A repo whose branch main holds the given files, checked out on a new branch.
const repoWith = (paths: string[]): string => {
  const repo = mkdtempSync(join(tmpdir(), 'flaky-gate-'))

  folders.push(repo)
  git(repo, 'init', '--quiet', '--initial-branch=main')
  git(repo, 'config', 'user.email', 'gate@example.com')
  git(repo, 'config', 'user.name', 'gate')
  git(repo, 'config', 'commit.gpgsign', 'false')

  for (const path of ['package.json', ...paths]) {
    write(repo, path, 'first\n')
  }

  git(repo, 'add', '--all')
  git(repo, 'commit', '--quiet', '--message', 'first')
  git(repo, 'switch', '--quiet', '--create', 'change')

  return repo
}

const commitAll = (repo: string): void => {
  git(repo, 'add', '--all')
  git(repo, 'commit', '--quiet', '--message', 'change')
}

// The stub stands in for pnpm and writes the argument list of each call to a log.
const runGate = (repo: string): Gate => {
  const bin = join(repo, '.bin')
  const log = join(repo, '.pnpm.log')

  write(repo, '.bin/pnpm', `#!/usr/bin/env bash\necho "$*" >> '${log}'\n`)
  chmodSync(join(bin, 'pnpm'), 0o755)
  write(repo, '.git/info/exclude', '.bin/\n.pnpm.log\n')

  const result = spawnSync('bash', [SCRIPT, 'main'], {
    cwd: repo,
    encoding: 'utf8',
    env: { PATH: `${bin}:${SYSTEM_PATH}` },
  })
  const runs = existsSync(log)
    ? readFileSync(log, 'utf8').trim().split('\n')
    : []

  return { runs, status: result.status ?? -1, stdout: result.stdout }
}

describe('repeatChangedTests.sh', () => {
  it('runs no test for a change to the package manifest only', () => {
    const repo = repoWith(['src/a.test.ts'])

    write(repo, 'package.json', 'second\n')
    commitAll(repo)

    expect(runGate(repo)).toStrictEqual({
      runs: [],
      status: 0,
      stdout: 'No changed test file since main.\n',
    })
  })

  it('runs no test for a change to one source file only', () => {
    const repo = repoWith(['src/a.ts', 'src/a.test.ts'])

    write(repo, 'src/a.ts', 'second\n')
    commitAll(repo)

    expect(runGate(repo).runs).toStrictEqual([])
  })

  it('runs only the changed test file 10 times with the manifest changed', () => {
    const repo = repoWith(['src/a.test.ts', 'src/b.test.ts'])

    write(repo, 'package.json', 'second\n')
    write(repo, 'src/a.test.ts', 'second\n')
    commitAll(repo)

    expect(runGate(repo)).toStrictEqual({
      runs: Array.from({ length: 10 }, () => `${RUN} src/a.test.ts`),
      status: 0,
      stdout: '',
    })
  })

  it('runs each untracked file of the client and server test patterns', () => {
    const repo = repoWith([])

    write(repo, 'src/new.test.tsx', 'new\n')
    write(repo, 'src/new.spec.ts', 'new\n')
    write(repo, 'scripts/new.test.ts', 'new\n')
    write(repo, 'eslint-rules/new.test.js', 'new\n')
    write(repo, 'e2e/new.e2e.ts', 'new\n')
    write(repo, 'src/new.integration.ts', 'new\n')
    write(repo, 'scripts/new.test.js', 'new\n')

    const [run] = runGate(repo).runs

    expect(run).toBe(
      `${RUN} eslint-rules/new.test.js scripts/new.test.ts src/new.spec.ts src/new.test.tsx`,
    )
  })

  it('runs no test for a test file that only main changed after the fork', () => {
    const repo = repoWith(['src/a.test.ts'])

    write(repo, 'src/b.ts', 'second\n')
    commitAll(repo)
    git(repo, 'switch', '--quiet', 'main')
    write(repo, 'src/a.test.ts', 'second\n')
    commitAll(repo)
    git(repo, 'switch', '--quiet', 'change')

    expect(runGate(repo).runs).toStrictEqual([])
  })

  it('runs no test for a deleted test file', () => {
    const repo = repoWith(['src/a.test.ts'])

    git(repo, 'rm', '--quiet', 'src/a.test.ts')
    commitAll(repo)

    expect(runGate(repo).runs).toStrictEqual([])
  })

  it('stops with the pnpm status when a run fails', () => {
    const repo = repoWith([])

    write(repo, 'src/new.test.ts', 'new\n')
    write(repo, '.bin/pnpm', '#!/usr/bin/env bash\nexit 3\n')
    chmodSync(join(repo, '.bin/pnpm'), 0o755)

    const result = spawnSync('bash', [SCRIPT, 'main'], {
      cwd: repo,
      encoding: 'utf8',
      env: { PATH: `${join(repo, '.bin')}:${SYSTEM_PATH}` },
    })

    expect(result.status).toBe(3)
  })
})
