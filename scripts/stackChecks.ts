import assert from 'node:assert'

export type Ancestor = { ahead: number; revision: string }

const MAIN = 'refs/remotes/origin/main'
const ORIGIN_HEAD = 'refs/remotes/origin/HEAD'
const ANCESTORS_MAX = 10_000

const isMain = (ancestor: Ancestor): number =>
  Number(ancestor.revision === MAIN)

const closerFirst = (left: Ancestor, right: Ancestor): number =>
  left.ahead - right.ahead ||
  isMain(right) - isMain(left) ||
  left.revision.localeCompare(right.revision)

// The closest ancestor branch is the parent of a stack. A tie goes to origin/main.
export const stackParent = (own: string, ancestors: Ancestor[]): string => {
  assert(own.startsWith('refs/remotes/origin/'))
  assert(own !== MAIN)
  assert(ancestors.length <= ANCESTORS_MAX)

  const candidates = ancestors
    .filter(({ ahead, revision }) => ahead > 0 && revision !== own)
    .filter(({ revision }) => revision !== ORIGIN_HEAD)
    .toSorted(closerFirst)

  const parent = candidates[0]?.revision ?? MAIN

  assert(parent.length > 0)
  assert(parent !== own)

  return parent
}
