import { liveDeviations, readDeviations } from '../deviations.ts'
import { type Outcome } from '../gates.ts'
import { readText, today } from '../io.ts'
import { readRecords } from '../routes.ts'
import { runSuite, type SuiteRunKind } from '../suite.ts'
import { labOutcome } from './labChecks.ts'
import {
  type Policy,
  problem,
  type Report,
  type RouteRecord,
} from './shared.ts'
import assert from 'node:assert'

const SUITE_ACTIONS: Record<Exclude<SuiteRunKind, 'passed'>, string> = {
  failed: 'Correct the first failure of the suite output below',
  missing: 'Create the suite file that lab.suite names',
  no_report: 'Make the suite write the file that lab.report names',
}

// Rule LAB-01. The suite measures, and this gate judges.
export const checkLab = (policy: Policy): Outcome => {
  assert(policy.lab.suite.length > 0)
  assert(policy.lab.report.length > 0)

  const run = runSuite(policy.lab.suite, policy.lab.report)

  if (run.kind !== 'passed') {
    return {
      notes: [],
      problems: [
        problem(run.summary, SUITE_ACTIONS[run.kind], 'LAB-01'),
        ...run.output,
      ],
    }
  }

  const report = JSON.parse(readText(policy.lab.report)) as Report

  assert(typeof report.routes === 'object')

  return labOutcome(
    report,
    readRecords<RouteRecord>(policy.routes.file),
    policy,
    liveDeviations(readDeviations(policy.deviation.file), today()),
  )
}
