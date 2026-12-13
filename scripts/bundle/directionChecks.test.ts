import {
  policyDirectionProblems,
  policyOnlyProblems,
  stageDirectionProblems,
} from './directionChecks.ts'
import { type Policy } from './shared.ts'
import { describe, expect, it } from 'vitest'

const policyWith = (changes: Partial<Policy> = {}): Policy => ({
  attestation: {
    days: 90,
    file: 'bundle/attestations.yaml',
    methods: ['inspection'],
    watched: {},
  },
  build: {
    env: { LC_ALL: 'C', TZ: 'UTC' },
    inline_max_bytes: 1_024,
    sourcemap: 'hidden',
    target: 'es2023',
  },
  ceiling: { css: 1_000, js: 1_000, loaded: 3_000, total: 3_000 },
  deviation: { file: 'bundle/deviations.yaml', max_days: 30 },
  files: {
    script: {
      compress: true,
      extensions: ['.js'],
      max_raw: 200,
      max_wire: 100,
      rule: 'BUD-05',
    },
  },
  gates: ['policy', 'size'],
  growth: { branch_max_bytes: 100, review_percent: 20 },
  measure: {
    brotli_quality: 11,
    sizes_file: 'bundle/sizes.json',
    skip_dir: '.vite',
    skip_extensions: ['.map'],
  },
  packages: { denied: ['core-js'] },
  routes: [
    {
      budget: { css: 400, js: 400, loaded: 1_200, total: 1_200 },
      owner: 'RobertoSpa',
      path: '/',
      stage: 'estimate',
    },
  ],
  shake: { side_effects: ['*.css'], test_patterns: ['.test.'] },
  stage: {
    lock_from: 'measured',
    margin: { analysis: 30, estimate: 50, measured: 20, released: 5 },
    order: ['estimate', 'analysis', 'measured', 'released'],
    slack_bytes: 100,
  },
  version: 1,
  ...changes,
})

describe('stageDirectionProblems', () => {
  it.each([
    ['measured', 'released', []],
    ['measured', 'measured', []],
    [
      'measured',
      'analysis',
      [
        '/ moves from the stage measured back to analysis. Do: Set the stage of / back to measured. Rule STG-03.',
      ],
    ],
  ])('from %s to %s gives %j', (before, after, wanted) => {
    const route = {
      budget: { css: 1, js: 1, loaded: 1, total: 1 },
      owner: 'a',
      path: '/',
    }

    expect(
      stageDirectionProblems(
        [{ ...route, stage: after }],
        [{ ...route, stage: before }],
        ['estimate', 'analysis', 'measured', 'released'],
      ),
    ).toStrictEqual(wanted)
  })
})

describe('policyDirectionProblems', () => {
  it('passes a smaller limit and a larger margin', () => {
    const now = policyWith({
      ceiling: { css: 900, js: 1_000, loaded: 3_000, total: 3_000 },
    })

    expect(policyDirectionProblems(now, policyWith(), [])).toStrictEqual([])
  })

  it('refuses a larger limit with no deviation record', () => {
    const now = policyWith({
      ceiling: { css: 1_001, js: 1_000, loaded: 3_000, total: 3_000 },
    })

    expect(policyDirectionProblems(now, policyWith(), [])).toStrictEqual([
      'ceiling.css moves from 1000 to 1001, the unsafe direction. Rule BSOT-04.',
    ])
  })

  it('passes a larger limit with a BSOT-04 record for its key', () => {
    const now = policyWith({
      ceiling: { css: 1_001, js: 1_000, loaded: 3_000, total: 3_000 },
    })

    expect(
      policyDirectionProblems(now, policyWith(), [
        { place: 'ceiling.css', rule: 'BSOT-04' },
      ]),
    ).toStrictEqual([])
  })

  it.each([
    [
      'a new file extension to skip',
      {
        measure: {
          brotli_quality: 11,
          sizes_file: 'bundle/sizes.json',
          skip_dir: '.vite',
          skip_extensions: ['.map', '.js'],
        },
      },
      'measure.skip_extensions changes, and it has no safe direction. Do: Make measure.skip_extensions the same as on main. Rule BSOT-04.',
    ],
    [
      'a shorter gate list',
      { gates: ['policy'] },
      'gates removes size, the unsafe direction. Rule BSOT-04.',
    ],
    [
      'a later lock stage',
      {
        stage: {
          lock_from: 'released',
          margin: { analysis: 30, estimate: 50, measured: 20, released: 5 },
          order: ['estimate', 'analysis', 'measured', 'released'],
          slack_bytes: 100,
        },
      },
      'stage.lock_from changes, and it has no safe direction. Do: Make stage.lock_from the same as on main. Rule BSOT-04.',
    ],
    [
      'a removed margin',
      {
        stage: {
          lock_from: 'measured',
          margin: { analysis: 30, estimate: 50, measured: 20 },
          order: ['estimate', 'analysis', 'measured', 'released'],
          slack_bytes: 100,
        },
      },
      'stage.margin.released changes, and it has no safe direction. Do: Make stage.margin.released the same as on main. Rule BSOT-04.',
    ],
    [
      'a new version of the policy',
      { version: 2 },
      'version changes, and it has no safe direction. Do: Make version the same as on main. Rule BSOT-04.',
    ],
  ])('refuses %s', (_title, changes, wanted) => {
    expect(
      policyDirectionProblems(policyWith(changes), policyWith(), []),
    ).toStrictEqual([wanted])
  })

  it('passes a key that the base policy does not hold', () => {
    const now = policyWith({
      schedule: { weekly_day: 'monday', weekly_time_utc: '06:00' },
    })

    expect(policyDirectionProblems(now, policyWith(), [])).toStrictEqual([])
  })

  it('refuses a key that leaves the policy', () => {
    const base = policyWith({
      schedule: { weekly_day: 'monday', weekly_time_utc: '06:00' },
    })

    expect(policyDirectionProblems(policyWith(), base, [])).toStrictEqual([
      'schedule.weekly_day changes, and it has no safe direction. Do: Make schedule.weekly_day the same as on main. Rule BSOT-04.',
      'schedule.weekly_time_utc changes, and it has no safe direction. Do: Make schedule.weekly_time_utc the same as on main. Rule BSOT-04.',
    ])
  })

  it('refuses a larger branch growth with no deviation record', () => {
    const now = policyWith({
      growth: { branch_max_bytes: 101, review_percent: 20 },
    })

    expect(policyDirectionProblems(now, policyWith(), [])).toStrictEqual([
      'growth.branch_max_bytes moves from 100 to 101, the unsafe direction. Rule BSOT-04.',
    ])
  })

  it('refuses a package that leaves the denied list', () => {
    const base = policyWith()
    const now = policyWith({ packages: { denied: [] } })

    expect(policyDirectionProblems(now, base, [])).toStrictEqual([
      'packages.denied removes core-js, the unsafe direction. Rule BSOT-04.',
    ])
  })

  it('passes a gate that joins the gate list', () => {
    const base = policyWith({ gates: ['policy'] })
    const now = policyWith({ gates: ['policy', 'attest'] })

    expect(policyDirectionProblems(now, base, [])).toStrictEqual([])
  })
})

describe('policyOnlyProblems', () => {
  const lower = policyWith({
    routes: [
      {
        budget: { css: 300, js: 400, loaded: 1_200, total: 1_200 },
        owner: 'RobertoSpa',
        path: '/',
        stage: 'estimate',
      },
    ],
  })

  it('passes a policy change alone', () => {
    expect(
      policyOnlyProblems(['bundle/policy.yaml'], lower, policyWith()),
    ).toStrictEqual([])
  })

  it('passes a new gate with its new block, next to other files', () => {
    const base = policyWith({ gates: ['policy', 'size'] })

    Reflect.deleteProperty(base, 'attestation')

    const now = policyWith({ gates: ['policy', 'size', 'attest'] })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'scripts/attest.ts'],
        now,
        base,
      ),
    ).toStrictEqual([])
  })

  it('refuses a gate that leaves the list, next to other files', () => {
    const now = policyWith({ gates: ['policy'] })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'scripts/attest.ts'],
        now,
        policyWith({ gates: ['policy', 'size'] }),
      ),
    ).toHaveLength(1)
  })

  it('passes a smaller budget next to other files', () => {
    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'src/app/main.tsx'],
        lower,
        policyWith(),
      ),
    ).toStrictEqual([])
  })

  it('passes a new route record and a stage that moves forward, next to other files', () => {
    const now = policyWith({
      routes: [
        {
          budget: { css: 400, js: 400, loaded: 1_200, total: 1_200 },
          owner: 'RobertoSpa',
          path: '/',
          stage: 'analysis',
        },
        {
          budget: { css: 100, js: 100, loaded: 300, total: 300 },
          owner: 'RobertoSpa',
          page: 'settings',
          path: '/settings',
          stage: 'estimate',
        },
      ],
    })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'src/pages/settings/ui/SettingsPage.tsx'],
        now,
        policyWith(),
      ),
    ).toStrictEqual([])
  })

  it('passes a removed route record and a renamed page, next to other files', () => {
    const home = {
      budget: { css: 400, js: 400, loaded: 1_200, total: 1_200 },
      owner: 'RobertoSpa',
      page: 'home',
      path: '/',
      stage: 'estimate',
    }
    const base = policyWith({
      routes: [
        home,
        {
          budget: { css: 100, js: 100, loaded: 300, total: 300 },
          owner: 'RobertoSpa',
          page: 'settings',
          path: '/settings',
          stage: 'estimate',
        },
      ],
    })
    const now = policyWith({
      routes: [{ ...home, page: 'start' }],
    })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'src/pages/start/ui/StartPage.tsx'],
        now,
        base,
      ),
    ).toStrictEqual([])
  })

  it('passes the same policy with its keys in a different sequence', () => {
    const { version, ...rest } = policyWith()
    const base = { ...rest, version }
    const now = { version, ...rest }

    expect(Object.keys(now)[0]).not.toBe(Object.keys(base)[0])

    expect(
      policyOnlyProblems(['bundle/policy.yaml', 'src/app/main.tsx'], now, base),
    ).toStrictEqual([])
  })

  it('refuses a larger budget next to other files', () => {
    const now = policyWith({
      routes: [
        {
          budget: { css: 400, js: 401, loaded: 1_200, total: 1_200 },
          owner: 'RobertoSpa',
          path: '/',
          stage: 'estimate',
        },
      ],
    })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'src/app/main.tsx'],
        now,
        policyWith(),
      ),
    ).toStrictEqual([
      'the branch changes bundle/policy.yaml and 1 more files. Only a smaller budget, a new or removed route record, a new page name, a stage that moves forward, and a new gate with its new key can go with other files. Do: Move the change of bundle/policy.yaml to its own pull request. Rule BSOT-03.',
    ])
  })

  it('refuses a different change of the policy next to other files', () => {
    const now = policyWith({
      growth: { branch_max_bytes: 50, review_percent: 20 },
    })

    expect(
      policyOnlyProblems(
        ['bundle/policy.yaml', 'src/app/main.tsx'],
        now,
        policyWith(),
      ),
    ).toStrictEqual([
      'the branch changes bundle/policy.yaml and 1 more files. Only a smaller budget, a new or removed route record, a new page name, a stage that moves forward, and a new gate with its new key can go with other files. Do: Move the change of bundle/policy.yaml to its own pull request. Rule BSOT-03.',
    ])
  })
})
