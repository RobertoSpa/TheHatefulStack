import { type Outcome } from '../gates.ts'
import { readText } from '../io.ts'
import { runSuite } from '../suite.ts'
import { missingGoldenProblems, recordPathsOf } from './golden.ts'
import { type Policy } from './policyChecks.ts'
import assert from 'node:assert'

// The problem lines of each route. The suite e2e/fuzz.e2e.ts writes it, and the gate keyboard reads it.
export type FuzzReport = { routes: Record<string, string[]> }

export const FUZZ_REPORT = 'reports/fuzz.json'
const FUZZ_SUITE = 'e2e/fuzz.e2e.ts'

export const checkFuzz = (policy: Policy): Outcome => {
  assert(policy.fuzz.keys.length > 0)
  assert(policy.fuzz.steps_per_route > 0)

  const paths = recordPathsOf(policy.criticality.file)

  if (paths.length === 0) {
    return {
      notes: ['no route has a record, so the fuzz run has nothing to read.'],
      problems: [],
    }
  }

  const missing = missingGoldenProblems(paths, policy.golden.focus_directory)

  if (missing.length > 0) {
    return { notes: [], problems: missing }
  }

  const run = runSuite(FUZZ_SUITE, FUZZ_REPORT)

  if (run.kind !== 'passed') {
    return {
      notes: [],
      problems: [
        `${run.summary}, so no fuzz result exists. Correct the first failure of the suite output below. Rule EV-06.`,
        ...run.output,
      ],
    }
  }

  const { routes } = JSON.parse(readText(FUZZ_REPORT)) as FuzzReport

  assert(Object.keys(routes).length === paths.length)

  return {
    notes: [
      `${paths.length} routes read, ${policy.fuzz.steps_per_route} keys on each one with the seed ${policy.fuzz.seed}`,
    ],
    problems: Object.values(routes).flat(),
  }
}
