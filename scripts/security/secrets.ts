import { type Outcome } from '../gates.ts'
import { trackedFiles } from '../git.ts'
import { execute } from '../io.ts'
import { type Policy } from './policyChecks.ts'
import { gitleaksProblems, secretFileProblems } from './secretsChecks.ts'
import assert from 'node:assert'

// CI scans each ref. A local run scans the branches and HEAD, so a local tool ref stops no push.
const scopeOptions = (): string[] => {
  const ci = process.env.CI ?? ''

  return ci === '' || ci === 'false' ? ['--log-opts=--branches HEAD'] : []
}

export const checkSecrets = (policy: Policy): Outcome => {
  assert(Array.isArray(policy.secrets.filename_patterns))
  assert(policy.secrets.filename_patterns.length > 0)

  const problems = [
    ...secretFileProblems(policy.secrets.filename_patterns, trackedFiles()),
    ...gitleaksProblems(
      execute('gitleaks', [
        'git',
        '--no-banner',
        '--redact',
        '--report-format',
        'json',
        '--report-path',
        '-',
        ...scopeOptions(),
        '.',
      ]),
    ),
  ]

  assert(problems.every((problem) => problem.length > 0))

  return { notes: [], problems }
}
