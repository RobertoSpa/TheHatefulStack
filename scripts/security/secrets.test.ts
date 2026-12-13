import { POLICY_PATHS, readPolicy } from '../policies.ts'
import { type Policy } from './policyChecks.ts'
import { checkSecrets } from './secrets.ts'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const policy = readPolicy<Policy>(POLICY_PATHS.security)
// Two parts, so that the pre-commit scan of this file finds no key.
const awsKey = ['AKIA', 'Z7VRSQ5TJN2XMBGQ'].join('')
let repository = ''

const git = (...args: string[]): string =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      ...args,
    ],
    { encoding: 'utf8' },
  ).trim()

const commitFile = (path: string, text: string): string => {
  writeFileSync(join(repository, path), text)
  git('add', path)
  git('commit', '--quiet', '--message', path)

  return git('rev-parse', 'HEAD').slice(0, 12)
}

beforeEach(() => {
  repository = mkdtempSync(join(tmpdir(), 'secrets-'))
  vi.stubEnv('GIT_DIR', join(repository, '.git'))
  vi.stubEnv('GIT_WORK_TREE', repository)
  vi.stubEnv('GIT_INDEX_FILE', join(repository, '.git', 'index'))
  git('init', '--quiet', '--initial-branch=main')
  commitFile('readme.txt', 'clean\n')
})

afterEach(() => {
  rmSync(repository, { force: true, recursive: true })
  vi.unstubAllEnvs()
})

describe('checkSecrets', () => {
  it('reports go when only a local tool ref outside the branch holds a secret', () => {
    vi.stubEnv('CI', '')
    git('switch', '--quiet', '--create', 'tool')
    commitFile('key.txt', `aws_key = "${awsKey}"\n`)
    git('update-ref', 'refs/tool/checkpoint', 'HEAD')
    git('switch', '--quiet', 'main')
    git('branch', '--quiet', '--delete', '--force', 'tool')

    expect(checkSecrets(policy).problems).toStrictEqual([])
  })

  it('reports no-go when a commit of the branch holds a secret', () => {
    vi.stubEnv('CI', '')
    const commit = commitFile('key.txt', `aws_key = "${awsKey}"\n`)

    expect(checkSecrets(policy).problems).toStrictEqual([
      `SEC-01 gitleaks: key.txt:1 aws-access-token in commit ${commit}`,
    ])
  })

  it('reports no-go when a local branch other than HEAD holds a secret', () => {
    vi.stubEnv('CI', '')
    git('switch', '--quiet', '--create', 'feature')
    const commit = commitFile('key.txt', `aws_key = "${awsKey}"\n`)
    git('switch', '--quiet', 'main')

    expect(checkSecrets(policy).problems).toStrictEqual([
      `SEC-01 gitleaks: key.txt:1 aws-access-token in commit ${commit}`,
    ])
  })

  it('reports no-go in CI when only a ref outside the branch holds a secret', () => {
    vi.stubEnv('CI', 'true')
    git('switch', '--quiet', '--create', 'tool')
    const commit = commitFile('key.txt', `aws_key = "${awsKey}"\n`)
    git('update-ref', 'refs/tool/checkpoint', 'HEAD')
    git('switch', '--quiet', 'main')
    git('branch', '--quiet', '--delete', '--force', 'tool')

    expect(checkSecrets(policy).problems).toStrictEqual([
      `SEC-01 gitleaks: key.txt:1 aws-access-token in commit ${commit}`,
    ])
  })
})
