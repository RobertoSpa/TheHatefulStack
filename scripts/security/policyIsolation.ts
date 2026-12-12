import { diffFiles } from '../git.ts'
import { policyIsolationProblems } from './pullRequestChecks.ts'
import assert from 'node:assert'

const USAGE = 'usage: policyIsolation.ts <base ref> <head sha>'

const main = (argv: string[]): number => {
  const [base, head] = argv

  assert(base !== undefined, USAGE)
  assert(base.length > 0, USAGE)
  assert(head !== undefined, USAGE)
  assert(/^[0-9a-f]{40}$/u.test(head), USAGE)

  const problems = policyIsolationProblems(
    diffFiles(base, ['--no-renames', '--diff-filter=a'], head),
    diffFiles(base, ['--no-renames'], head),
  )

  for (const problem of problems) {
    console.error(`pre-push: ${problem}`)
  }

  return problems.length === 0 ? 0 : 1
}

process.exitCode = main(process.argv.slice(2))
