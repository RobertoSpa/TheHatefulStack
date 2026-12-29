import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'template.ts')
const TEMPLATE_URL = 'https://github.com/RobertoSpa/TheHatefulStack.git'

type Move = { output: string; status: null | number }

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

// A clean environment keeps the GIT_DIR of a git hook away from the real repo.
const git = (repo: string, ...args: string[]): string => {
  const result = spawnSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    env: { HOME: repo, PATH: '/usr/bin:/bin' },
  })

  expect(result.status).toBe(0)

  return result.stdout.trim()
}

const repoAt = (prefix: string): string => {
  const repo = mkdtempSync(join(tmpdir(), prefix))

  folders.push(repo)
  git(repo, 'init', '--quiet', '--initial-branch=main')
  git(repo, 'config', 'user.email', 'gate@example.com')
  git(repo, 'config', 'user.name', 'gate')
  git(repo, 'config', 'commit.gpgsign', 'false')

  return repo
}

const commit = (repo: string, subject: string): string => {
  git(repo, 'commit', '--quiet', '--allow-empty', '--message', subject)

  return git(repo, 'rev-parse', 'HEAD')
}

// The clone gets the template history from a folder, not from GitHub.
const cloneOf = (template: string, manifest: string): string => {
  const clone = repoAt('template-clone-')

  git(clone, 'config', `url.file://${template}.insteadOf`, TEMPLATE_URL)
  writeFileSync(join(clone, 'package.json'), manifest)

  return clone
}

const move = (clone: string, ...commits: string[]): Move => {
  const result = spawnSync(process.execPath, [SCRIPT, 'move', ...commits], {
    cwd: clone,
    encoding: 'utf8',
    env: { HOME: clone, PATH: '/usr/bin:/bin' },
  })

  return { output: result.stdout + result.stderr, status: result.status }
}

const manifestOf = (clone: string): string =>
  readFileSync(join(clone, 'package.json'), 'utf8')

const stampedWith = (sha: string): string =>
  `{\n  "name": "clone",\n  "templateCommit": "${sha}",\n  "private": true\n}\n`

describe('template.ts move', () => {
  it('writes the full hash for the 12 characters of a later commit and prints each change it passes', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const second = commit(template, 'feat: second (#2)')
    const third = commit(template, 'feat: third (#3)')

    commit(template, 'feat: fourth (#4)')

    const clone = cloneOf(template, stampedWith(first))

    expect(move(clone, third.slice(0, 12))).toStrictEqual({
      output: `${third.slice(0, 12)} feat: third (#3)\n${second.slice(0, 12)} feat: second (#2)\ntemplateCommit: ${third}. Commit package.json.\n`,
      status: 0,
    })
    expect(manifestOf(clone)).toBe(stampedWith(third))
  })

  it('moves to an earlier commit and passes no change', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const second = commit(template, 'feat: second (#2)')
    const clone = cloneOf(template, stampedWith(second))

    expect(move(clone, first)).toStrictEqual({
      output: `No template changes.\ntemplateCommit: ${first}. Commit package.json.\n`,
      status: 0,
    })
    expect(manifestOf(clone)).toBe(stampedWith(first))
  })

  it('gives a stamp to a clone with no stamp', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const clone = cloneOf(template, '{ "name": "clone", "version": "1.0.0" }')

    expect(move(clone, first)).toStrictEqual({
      output: `${first.slice(0, 12)} feat: first (#1)\ntemplateCommit: ${first}. Commit package.json.\nNo templateCommit in package.json, so each template change shows.\n`,
      status: 0,
    })
    expect(manifestOf(clone)).toBe(
      `{\n  "name": "clone",\n  "version": "1.0.0",\n  "templateCommit": "${first}"\n}\n`,
    )
  })

  it('refuses a commit that only the clone holds', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const clone = cloneOf(template, stampedWith(first))
    const own = commit(clone, 'feat: own (#1)')

    expect(move(clone, own)).toStrictEqual({
      output: `${own} is not a commit of the template branch main.\n`,
      status: 1,
    })
    expect(manifestOf(clone)).toBe(stampedWith(first))
  })

  it.each([
    ['no commit', []],
    ['two commits', ['aaaaaaaaaaaa', 'bbbbbbbbbbbb']],
    ['an empty commit', ['']],
    ['11 characters', ['aaaaaaaaaaa']],
    ['41 characters', ['a'.repeat(41)]],
    ['a branch name', ['main']],
  ])('prints the usage for %s', (_name, commits) => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const clone = cloneOf(template, stampedWith(first))
    const { output, status } = move(clone, ...commits)

    expect(output).toContain('usage: ')
    expect(output).toContain('move <commit>')
    expect(status).toBe(1)
    expect(manifestOf(clone)).toBe(stampedWith(first))
  })

  it('changes no file when the fetch fails, also with an earlier history', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const second = commit(template, 'feat: second (#2)')
    const clone = cloneOf(template, stampedWith(first))

    expect(move(clone, first).status).toBe(0)
    rmSync(template, { force: true, recursive: true })

    const { output, status } = move(clone, second)

    expect(output).toContain(`git fetch ${TEMPLATE_URL} failed: `)
    expect(status).toBe(1)
    expect(manifestOf(clone)).toBe(stampedWith(first))
  })

  it('changes no file when the present stamp is not a commit', () => {
    const template = repoAt('template-')
    const first = commit(template, 'feat: first (#1)')
    const absent = 'a'.repeat(40)
    const clone = cloneOf(template, stampedWith(absent))

    expect(move(clone, first)).toStrictEqual({
      output: `git log ${absent}..${first} failed.\n`,
      status: 1,
    })
    expect(manifestOf(clone)).toBe(stampedWith(absent))
  })
})
