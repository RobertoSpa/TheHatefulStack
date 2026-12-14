import {
  type AttestRecord,
  type Due,
  kindsOf,
  type RecordContext,
  recordProblems,
} from './attestChecks.ts'
import { describe, expect, it } from 'vitest'

const RULES = [
  '- **HPT-05 (M, attested).** The agent runs `pnpm gates`. Cause: x. Test: the proof paragraph. Record: merge.',
  '- **HPT-08 (M, attested).** An alert has an owner. Cause: x. Test: each alert. Record: watched.',
  '- **INC-02 (M, attested).** A postmortem names no person. Cause: x. Test: the user reads the file. Record: incident.',
  '- **SEC-01 (M, proven).** No secret is in a commit. Cause: x. Test: `gitleaks`.',
].join('\n')

const contextWith = (fields: Partial<RecordContext>): RecordContext => ({
  agentNames: ['agent', 'claude'],
  days: 90,
  methods: ['analysis', 'demonstration', 'inspection', 'test'],
  today: '2026-12-13',
  ...fields,
})

const WORKFLOWS: Due = {
  expires: true,
  hash: 'a1b2c3d4',
  place: '.github/workflows',
  rule: 'HPT-08',
}
const POSTMORTEM: Due = {
  expires: false,
  hash: 'e5f6a7b8',
  place: 'docs/postmortems/2026-12-01-leaked-token.md',
  rule: 'INC-02',
}

const recordOf = (due: Due, fields: Partial<AttestRecord>): AttestRecord => ({
  commit: '345cb4724466',
  date: '2026-12-10',
  hash: due.hash,
  method: 'inspection',
  observed: 'each alert of the 9 workflows names an owner and an action',
  place: due.place,
  rule: due.rule,
  signer: 'RobertoSpa',
  ...fields,
})

describe('kindsOf', () => {
  it('reads the record kind of each attested rule', () => {
    expect(kindsOf(RULES)).toStrictEqual({
      kinds: { 'HPT-05': 'merge', 'HPT-08': 'watched', 'INC-02': 'incident' },
      problems: [],
    })
  })

  it('refuses an attested rule line with no record kind', () => {
    const text = RULES.replace(' Record: watched.', '')

    expect(kindsOf(text).problems).toStrictEqual([
      'HPT-08 is attested and names no record kind. End the rule line with "Record: merge.", "Record: incident.", "Record: stop.", or "Record: watched.". Rule REC-01.',
    ])
  })

  it('reads the record kind stop', () => {
    const text = RULES.replace('Record: merge.', 'Record: stop.')

    expect(kindsOf(text).kinds['HPT-05']).toBe('stop')
  })

  it('refuses a record kind that is not one of the four', () => {
    const text = RULES.replace('Record: merge.', 'Record: release.')

    expect(kindsOf(text).problems).toHaveLength(1)
  })
})

describe('recordProblems', () => {
  it('accepts a live record for each due place', () => {
    const records = [recordOf(WORKFLOWS, {}), recordOf(POSTMORTEM, {})]

    expect(
      recordProblems(records, [WORKFLOWS, POSTMORTEM], contextWith({})),
    ).toStrictEqual([])
  })

  it('refuses a postmortem with no record, and names the hash to sign', () => {
    expect(recordProblems([], [POSTMORTEM], contextWith({}))).toStrictEqual([
      'INC-02 has no record for docs/postmortems/2026-12-01-leaked-token.md. Sign one with the hash e5f6a7b8. Rule REC-02.',
    ])
  })

  it('refuses a record whose place changed after the signature', () => {
    const records = [recordOf(WORKFLOWS, { hash: '00000000' })]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toStrictEqual(
      [
        'the record of HPT-08 for .github/workflows has the hash 00000000, and the place has the hash a1b2c3d4. The place changed after the signature. Rule REC-03.',
      ],
    )
  })

  it.each([
    {
      date: '2026-09-14',
      name: 'accepts a watched record on its last day',
      problems: 0,
    },
    {
      date: '2026-09-13',
      name: 'refuses a watched record one day after the limit',
      problems: 1,
    },
  ])('$name', ({ date, problems }) => {
    const records = [recordOf(WORKFLOWS, { date })]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toHaveLength(
      problems,
    )
  })

  it('keeps an incident record past the age limit', () => {
    const records = [recordOf(POSTMORTEM, { date: '2025-01-01' })]

    expect(
      recordProblems(records, [POSTMORTEM], contextWith({})),
    ).toStrictEqual([])
  })

  it('refuses a record that the agent signed', () => {
    const records = [recordOf(WORKFLOWS, { signer: 'Claude' })]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toStrictEqual(
      [
        'the record of HPT-08 for .github/workflows is signed by Claude. The party that wrote the code does not sign the proof. Rule REC-04.',
      ],
    )
  })

  it.each([
    { field: 'observed', value: 'pass', want: 'REC-05' },
    { field: 'method', value: 'glance', want: 'REC-06' },
    { field: 'commit', value: '', want: 'REC-02' },
  ])(
    'refuses the $field value "$value" with $want',
    ({ field, value, want }) => {
      const records = [recordOf(WORKFLOWS, { [field]: value })]
      const problems = recordProblems(records, [WORKFLOWS], contextWith({}))

      expect(problems).toHaveLength(1)
      expect(problems[0]).toContain(want)
    },
  )

  it.each([
    {
      date: '2026-02-31',
      due: WORKFLOWS,
      name: 'a day that the calendar does not have',
    },
    {
      date: '2026-13-01',
      due: WORKFLOWS,
      name: 'a month that the calendar does not have',
    },
    { date: '2026-12-14', due: WORKFLOWS, name: 'a date after the run date' },
    {
      date: 'yesterday',
      due: POSTMORTEM,
      name: 'an incident record with no ISO date',
    },
  ])('refuses $name', ({ date, due }) => {
    const problems = recordProblems(
      [recordOf(due, { date })],
      [due],
      contextWith({}),
    )

    expect(problems).toStrictEqual([
      `the record of ${due.rule} for ${due.place} has the date ${date}, which is not a past day as YYYY-MM-DD. Rule REC-02.`,
    ])
  })

  it('refuses a commit that is not a git object id', () => {
    const records = [recordOf(WORKFLOWS, { commit: 'main' })]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toStrictEqual(
      [
        'the record of HPT-08 for .github/workflows has the commit main, which is not a git object id. Rule REC-02.',
      ],
    )
  })

  it.each([
    {
      name: 'accepts a name that holds an agent word',
      problems: 0,
      signer: 'Reagent Smith',
    },
    {
      name: 'refuses an agent word in a name of two words',
      problems: 1,
      signer: 'review agent',
    },
  ])('$name', ({ problems, signer }) => {
    const records = [recordOf(WORKFLOWS, { signer })]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toHaveLength(
      problems,
    )
  })

  it('refuses two records for one rule and one place', () => {
    const records = [recordOf(WORKFLOWS, {}), recordOf(WORKFLOWS, {})]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toStrictEqual(
      [
        'HPT-08 has 2 records for .github/workflows. Keep the one record of the last check. Rule REC-02.',
      ],
    )
  })

  it('refuses a record that no due place asks for', () => {
    const records = [recordOf(WORKFLOWS, {}), recordOf(POSTMORTEM, {})]

    expect(recordProblems(records, [WORKFLOWS], contextWith({}))).toStrictEqual(
      [
        'the record of INC-02 for docs/postmortems/2026-12-01-leaked-token.md matches no rule and place that a record is due for. Delete it, or correct its rule and place. Rule REC-02.',
      ],
    )
  })
})
