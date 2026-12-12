import {
  limitsOf,
  numberProblems,
  routeRecordProblems,
} from './policyChecks.ts'
import { describe, expect, it } from 'vitest'

const POLICY = {
  deviation: { file: 'timing/deviations.yaml', max_days: 30 },
  gates: ['policy', 'lab'],
  lab: {
    interaction_threshold_ms: 16,
    report: 'reports/timing.json',
    runs: 5,
    suite: 'e2e/timing.e2e.ts',
  },
  limits: { inp_ms: 200, lcp_ms: 2_500 },
  routes: { file: 'timing/routes.yaml' },
  version: 1,
}

describe('numberProblems', () => {
  it('gives no problem for the policy of the template', () => {
    expect(numberProblems(POLICY)).toStrictEqual([])
  })

  it.each([
    [
      { lab: { ...POLICY.lab, runs: 0 } },
      'lab.runs is 0, and it must be a positive integer. Do: Set lab.runs to a positive integer. Rule TSOT-01.',
    ],
    [
      { limits: { inp_ms: 200, lcp_ms: 2_500.5 } },
      'limits.lcp_ms is 2500.5, and it must be a positive integer. Do: Set limits.lcp_ms to a positive integer. Rule TSOT-01.',
    ],
    [
      { lab: { ...POLICY.lab, interaction_threshold_ms: 15 } },
      'lab.interaction_threshold_ms is 15, and Chrome accepts 16 or more. Do: Set lab.interaction_threshold_ms to 16 or more. Rule LAB-03.',
    ],
    [
      { lab: { ...POLICY.lab, runs: 101 } },
      'lab.runs is 101, and the limit is 100. Do: Set lab.runs to 100 or less. Rule TSOT-01.',
    ],
  ])('names the defect of %o', (change, problem) => {
    expect(numberProblems({ ...POLICY, ...change })).toStrictEqual([problem])
  })
})

describe('routeRecordProblems', () => {
  it('gives no problem when each bundle route has a record', () => {
    expect(
      routeRecordProblems([{ control: 'Save', path: '/' }], ['/']),
    ).toStrictEqual([])
  })

  it.each([
    [
      [{ path: 'settings' }],
      ['/'],
      [
        'record 0 has the path settings, and a path starts with /. Do: Start the path of record 0 with /. Rule LAB-02.',
        'the route / has a record in bundle/policy.yaml and no record in routes. Do: Add a record for / to routes.file. Rule LAB-02.',
      ],
    ],
    [
      [{ path: '/' }, { path: '/' }],
      ['/'],
      [
        'record 1 has the path / a second time. Do: Remove the second record of /. Rule LAB-02.',
      ],
    ],
    [
      [{ control: '', path: '/' }],
      ['/'],
      [
        'record 0 has an empty control. Do: Remove the control of record 0, or set it to the visible text of the control. Rule LAB-03.',
      ],
    ],
  ])('names the defects of %j', (records, bundlePaths, problems) => {
    expect(routeRecordProblems(records, bundlePaths)).toStrictEqual(problems)
  })
})

describe('limitsOf', () => {
  it('gives each number with its safe direction', () => {
    expect(limitsOf(POLICY)).toStrictEqual({
      lists: [],
      numbers: [
        ['deviation.max_days', 30, 'smaller'],
        ['lab.interaction_threshold_ms', 16, 'smaller'],
        ['lab.runs', 5, 'larger'],
        ['limits.inp_ms', 200, 'smaller'],
        ['limits.lcp_ms', 2_500, 'smaller'],
      ],
    })
  })
})
