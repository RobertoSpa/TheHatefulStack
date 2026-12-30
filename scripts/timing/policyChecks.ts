import { type Direction, type Limits } from '../directions.ts'
import { ROUTE_LIST_PATH } from '../routes.ts'
import { type Policy, problem, type RouteRecord } from './shared.ts'
import assert from 'node:assert'

// Chrome refuses a durationThreshold below 16 ms for an event observer.
const INTERACTION_THRESHOLD_MS_MIN = 16
// The suite and labChecks.ts hold the same limit of samples per route.
const RUNS_MAX = 100
const RECORDS_MAX = 1_000
const SAFE_NUMBERS: Array<[string, (policy: Policy) => number, Direction]> = [
  ['deviation.max_days', (policy) => policy.deviation.max_days, 'smaller'],
  [
    'lab.interaction_threshold_ms',
    (policy) => policy.lab.interaction_threshold_ms,
    'smaller',
  ],
  ['lab.runs', (policy) => policy.lab.runs, 'larger'],
  ['limits.inp_ms', (policy) => policy.limits.inp_ms, 'smaller'],
  ['limits.lcp_ms', (policy) => policy.limits.lcp_ms, 'smaller'],
]

export const numberProblems = (policy: Policy): string[] => {
  assert(typeof policy.lab.runs === 'number')
  assert(SAFE_NUMBERS.length > 0)

  const problems = SAFE_NUMBERS.flatMap(([key, read]) => {
    const value = read(policy)

    if (Number.isInteger(value) && value > 0) {
      return []
    }

    return [
      problem(
        `${key} is ${value}, and it must be a positive integer`,
        `Set ${key} to a positive integer`,
        'TSOT-01',
      ),
    ]
  })

  if (policy.lab.interaction_threshold_ms < INTERACTION_THRESHOLD_MS_MIN) {
    problems.push(
      problem(
        `lab.interaction_threshold_ms is ${policy.lab.interaction_threshold_ms}, and Chrome accepts ${INTERACTION_THRESHOLD_MS_MIN} or more`,
        `Set lab.interaction_threshold_ms to ${INTERACTION_THRESHOLD_MS_MIN} or more`,
        'LAB-03',
      ),
    )
  }

  if (policy.lab.runs > RUNS_MAX) {
    problems.push(
      problem(
        `lab.runs is ${policy.lab.runs}, and the limit is ${RUNS_MAX}`,
        `Set lab.runs to ${RUNS_MAX} or less`,
        'TSOT-01',
      ),
    )
  }

  assert(problems.length <= SAFE_NUMBERS.length + 2)

  return problems
}

const recordProblems = (record: RouteRecord, index: number): string[] => {
  assert(index >= 0)
  assert(index < RECORDS_MAX)

  const problems: string[] = []

  if (!record.path.startsWith('/')) {
    problems.push(
      problem(
        `record ${index} has the path ${record.path}, and a path starts with /`,
        `Start the path of record ${index} with /`,
        'LAB-02',
      ),
    )
  }

  if (record.control !== undefined && record.control.trim().length === 0) {
    problems.push(
      problem(
        `record ${index} has an empty control`,
        `Remove the control of record ${index}, or set it to the visible text of the control`,
        'LAB-03',
      ),
    )
  }

  return problems
}

export const routeRecordProblems = (
  records: RouteRecord[],
  routePaths: string[],
): string[] => {
  assert(records.length <= RECORDS_MAX)
  assert(routePaths.length <= RECORDS_MAX)

  const seen = new Set<string>()
  const problems: string[] = []

  for (const [index, record] of records.entries()) {
    problems.push(...recordProblems(record, index))

    if (seen.has(record.path)) {
      problems.push(
        problem(
          `record ${index} has the path ${record.path} a second time`,
          `Remove the second record of ${record.path}`,
          'LAB-02',
        ),
      )
    }

    seen.add(record.path)
  }

  for (const path of routePaths.filter((one) => !seen.has(one))) {
    problems.push(
      problem(
        `the route ${path} is in ${ROUTE_LIST_PATH} and has no record in routes`,
        `Add a record for ${path} to routes.file`,
        'LAB-02',
      ),
    )
  }

  assert(seen.size <= records.length)

  return problems
}

// A smaller limit and more runs are the safe direction. Rule TSOT-03.
export const limitsOf = (policy: Policy): Limits => {
  assert(policy.limits.lcp_ms > 0)
  assert(policy.lab.runs > 0)

  const limits: Limits = {
    lists: [],
    numbers: SAFE_NUMBERS.map(([key, read, safe]) => [key, read(policy), safe]),
  }

  assert(limits.numbers.length === SAFE_NUMBERS.length)

  return limits
}
