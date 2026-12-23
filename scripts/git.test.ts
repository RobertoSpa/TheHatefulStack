import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const CALL = `import { mergeBaseOfMain } from '${join(import.meta.dirname, 'git.ts')}'
console.log(JSON.stringify(mergeBaseOfMain() ?? null))`

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

// A clean environment keeps the GIT_DIR of a git hook away from the real repo.
const run = (repo: string, command: string, args: string[]): string => {
  const result = spawnSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    env: { HOME: repo, PATH: '/usr/bin:/bin' },
  })

  expect(result.status).toBe(0)

  return result.stdout.trim()
}

// Two equal commits in one second get one id, so each commit has its own message.
const commit = (repo: string, message: string): string => {
  run(repo, 'git', ['commit', '--quiet', '--allow-empty', '--message', message])

  return run(repo, 'git', ['rev-parse', 'HEAD'])
}

const repoOn = (branch: string): string => {
  const repo = mkdtempSync(join(tmpdir(), 'merge-base-'))

  folders.push(repo)
  run(repo, 'git', ['init', '--quiet', `--initial-branch=${branch}`])
  run(repo, 'git', ['config', 'user.email', 'gate@example.com'])
  run(repo, 'git', ['config', 'user.name', 'gate'])
  run(repo, 'git', ['config', 'commit.gpgsign', 'false'])
  commit(repo, 'first')

  return repo
}

const mergeBaseIn = (repo: string): string =>
  run(repo, process.execPath, ['--input-type=module', '--eval', CALL])

describe('mergeBaseOfMain', () => {
  it('gives the commit where the branch left main, not the newest main', () => {
    const repo = repoOn('main')
    const fork = run(repo, 'git', ['rev-parse', 'HEAD'])

    run(repo, 'git', ['switch', '--quiet', '--create', 'change'])
    const head = commit(repo, 'change')
    run(repo, 'git', ['switch', '--quiet', 'main'])
    commit(repo, 'newer main')
    run(repo, 'git', ['switch', '--quiet', 'change'])

    expect(JSON.parse(mergeBaseIn(repo))).toStrictEqual({
      commit: fork,
      head,
      ref: 'main',
    })
  })

  it('gives nothing in a repo with no main', () => {
    expect(mergeBaseIn(repoOn('trunk'))).toBe('null')
  })

  it('gives nothing for a branch with no commit of main', () => {
    const repo = repoOn('main')

    run(repo, 'git', ['switch', '--quiet', '--orphan', 'change'])
    commit(repo, 'orphan')

    expect(mergeBaseIn(repo)).toBe('null')
  })
})
