import assert from 'node:assert'

export type CommitVerification = {
  reason: string
  sha: string
  verified: boolean
}

// The GitHub API lists 250 commits of a pull request and no more.
const COMMITS_MAX = 250
const SHA_CHARS = 12

export const unsignedCommitProblems = (
  commits: CommitVerification[],
): string[] => {
  assert(commits.length <= COMMITS_MAX)

  if (commits.length === COMMITS_MAX) {
    return [
      `the pull request has ${COMMITS_MAX} commits, and GitHub lists no more. Split the pull request. Rule REPO-03.`,
    ]
  }

  const problems = commits
    .filter((commit) => !commit.verified)
    .map(
      (commit) =>
        `commit ${commit.sha.slice(0, SHA_CHARS)} is not signed (${commit.reason}). Rule REPO-03.`,
    )

  assert(problems.length <= commits.length)

  return problems
}
