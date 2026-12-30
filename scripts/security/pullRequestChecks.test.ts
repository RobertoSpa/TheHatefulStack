import { unsignedCommitProblems } from './pullRequestChecks.ts'
import { describe, expect, it } from 'vitest'

const FIRST = 'a'.repeat(40)
const SECOND = 'b'.repeat(40)

describe('unsignedCommitProblems', () => {
  it('accepts a pull request whose commits are all verified', () => {
    const commits = [
      { reason: 'valid', sha: FIRST, verified: true },
      { reason: 'valid', sha: SECOND, verified: true },
    ]

    expect(unsignedCommitProblems(commits)).toStrictEqual([])
  })

  it.each([
    ['unsigned', 'commit bbbbbbbbbbbb is not signed (unsigned). Rule REPO-03.'],
    [
      'unknown_key',
      'commit bbbbbbbbbbbb is not signed (unknown_key). Rule REPO-03.',
    ],
  ])('refuses one commit that GitHub reads as %s', (reason, problem) => {
    const commits = [
      { reason: 'valid', sha: FIRST, verified: true },
      { reason, sha: SECOND, verified: false },
    ]

    expect(unsignedCommitProblems(commits)).toStrictEqual([problem])
  })

  it('accepts 249 verified commits', () => {
    const commits = Array.from({ length: 249 }, () => ({
      reason: 'valid',
      sha: FIRST,
      verified: true,
    }))

    expect(unsignedCommitProblems(commits)).toStrictEqual([])
  })

  it('refuses 250 commits, because GitHub lists no more', () => {
    const commits = Array.from({ length: 250 }, () => ({
      reason: 'valid',
      sha: FIRST,
      verified: true,
    }))

    expect(unsignedCommitProblems(commits)).toStrictEqual([
      'the pull request has 250 commits, and GitHub lists no more. Split the pull request. Rule REPO-03.',
    ])
  })
})
