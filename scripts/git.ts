import { execute } from './io.ts'
import { type Ancestor } from './stackChecks.ts'
import assert from 'node:assert'

// The pre-push hook and CI compare with origin/main, so each pipeline does too.
const BASE_REFS = ['origin/main', 'main']

export type OnMain = {
  ref: string | undefined
  texts: Array<string | undefined>
}

const baseRef = (): string | undefined => {
  assert(BASE_REFS.length > 0)

  const found = BASE_REFS.find(
    (ref) =>
      execute('git', ['rev-parse', '--verify', '--quiet', ref]).status === 0,
  )

  assert(found === undefined || BASE_REFS.includes(found))

  return found
}

const onBase = (ref: string, path: string): string | undefined => {
  assert(ref.length > 0)
  assert(path.length > 0)

  const shown = execute('git', ['show', `${ref}:${path}`])

  return shown.status === 0 ? shown.output : undefined
}

export const onMain = (paths: string[]): OnMain => {
  assert(paths.length > 0)
  assert(paths.every((path) => path.length > 0))

  const ref = baseRef()

  if (ref === undefined) {
    return { ref, texts: paths.map(() => undefined) }
  }

  const texts = paths.map((path) => onBase(ref, path))

  assert(BASE_REFS.includes(ref))
  assert(texts.length === paths.length)

  return { ref, texts }
}

export type MergeBase = { commit: string; head: string; ref: string }

export const mergeBaseOfMain = (): MergeBase | undefined => {
  const ref = baseRef()

  if (ref === undefined) {
    return undefined
  }

  const merged = execute('git', ['merge-base', 'HEAD', ref])

  if (merged.status !== 0) {
    return undefined
  }

  const head = execute('git', ['rev-parse', 'HEAD'])

  assert(head.status === 0, 'git rev-parse HEAD failed')

  return { commit: merged.stdout.trim(), head: head.stdout.trim(), ref }
}

export const diffFiles = (
  ref: string,
  flags: string[],
  head = 'HEAD',
): string[] => {
  assert(ref.length > 0)
  assert(head.length > 0)
  assert(flags.every((flag) => flag.startsWith('--')))

  const listed = execute('git', [
    'diff',
    '--name-only',
    ...flags,
    `${ref}...${head}`,
  ])

  assert(listed.status === 0, `git diff --name-only ${ref}...${head} failed`)

  const files = listed.output.split('\n').filter((line) => line.length > 0)

  assert(files.length <= 100_000)

  return files
}

const REMOTE_MAIN = 'refs/remotes/origin/main'

const isAncestor = (revision: string, head: string): boolean => {
  assert(revision.length > 0)
  assert(head.length > 0)

  const status = execute('git', [
    'merge-base',
    '--is-ancestor',
    revision,
    head,
  ]).status

  assert(status === 0 || status === 1, `git merge-base ${revision} failed`)

  return status === 0
}

const aheadOf = (revision: string, head: string): Ancestor => {
  const counted = execute('git', [
    'rev-list',
    '--count',
    `${revision}..${head}`,
  ])

  assert(counted.status === 0, `git rev-list ${revision}..${head} failed`)

  const ahead = Number(counted.stdout.trim())

  assert(Number.isInteger(ahead))
  assert(ahead >= 0)

  return { ahead, revision }
}

// origin/main and each remote branch or pushed commit that head descends from.
export const ancestorsOf = (head: string, pushed: string[]): Ancestor[] => {
  assert(/^[0-9a-f]{40}$/u.test(head))
  assert(pushed.every((revision) => /^[0-9a-f]{40}$/u.test(revision)))

  const listed = execute('git', [
    'for-each-ref',
    '--merged',
    head,
    '--format=%(refname)',
    'refs/remotes/origin',
  ])

  assert(listed.status === 0, 'git for-each-ref failed')

  const merged = listed.stdout.split('\n').filter((line) => line.length > 0)
  const revisions = new Set([
    REMOTE_MAIN,
    ...merged,
    ...pushed.filter((revision) => isAncestor(revision, head)),
  ])

  assert(revisions.size <= 10_000)

  return [...revisions].map((revision) => aheadOf(revision, head))
}

// The files that the commits of the branch change, with no uncommitted work.
export const changedFiles = (ref: string): string[] => diffFiles(ref, [])

// The object id of a committed file or folder. A path that HEAD does not hold has none.
export const objectIdAtHead = (path: string): string | undefined => {
  assert(path.length > 0)
  assert(!path.startsWith('/'))

  const parsed = execute('git', [
    'rev-parse',
    '--verify',
    '--quiet',
    `HEAD:${path}`,
  ])

  return parsed.status === 0 ? parsed.output.trim() : undefined
}

export const trackedFiles = (): string[] => {
  const listing = execute('git', ['ls-files', '-z'])

  assert(listing.status === 0, 'git ls-files failed')

  const files = listing.output.split('\0').filter((path) => path.length > 0)

  assert(files.length > 0)

  return files
}
