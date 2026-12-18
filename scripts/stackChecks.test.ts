import { stackParent } from './stackChecks.ts'
import { describe, expect, it } from 'vitest'

describe('stackParent', () => {
  it('gives origin/main when no other branch is an ancestor', () => {
    const ancestors = [{ ahead: 3, revision: 'refs/remotes/origin/main' }]

    expect(stackParent('refs/remotes/origin/feat/b', ancestors)).toBe(
      'refs/remotes/origin/main',
    )
  })

  it('gives the parent branch that is closer than origin/main', () => {
    const ancestors = [
      { ahead: 5, revision: 'refs/remotes/origin/main' },
      { ahead: 2, revision: 'refs/remotes/origin/feat/a' },
    ]

    expect(stackParent('refs/remotes/origin/feat/b', ancestors)).toBe(
      'refs/remotes/origin/feat/a',
    )
  })

  it('gives origin/main over a merged branch at the same distance', () => {
    const ancestors = [
      { ahead: 4, revision: 'refs/remotes/origin/chore/merged' },
      { ahead: 4, revision: 'refs/remotes/origin/main' },
    ]

    expect(stackParent('refs/remotes/origin/feat/b', ancestors)).toBe(
      'refs/remotes/origin/main',
    )
  })

  it.each([
    {
      name: 'skips the remote copy of the pushed branch',
      skipped: { ahead: 1, revision: 'refs/remotes/origin/feat/b' },
    },
    {
      name: 'skips a branch at the pushed commit',
      skipped: { ahead: 0, revision: 'refs/remotes/origin/feat/copy' },
    },
    {
      name: 'skips origin/HEAD',
      skipped: { ahead: 1, revision: 'refs/remotes/origin/HEAD' },
    },
  ])('$name', ({ skipped }) => {
    const ancestors = [
      { ahead: 3, revision: 'refs/remotes/origin/main' },
      skipped,
    ]

    expect(stackParent('refs/remotes/origin/feat/b', ancestors)).toBe(
      'refs/remotes/origin/main',
    )
  })
})
