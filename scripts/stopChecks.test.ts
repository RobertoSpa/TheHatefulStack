import { countStops, stopProblems, stopWarnings } from './stopChecks.ts'
import { describe, expect, it } from 'vitest'

describe('countStops', () => {
  it('counts 2 recorded stops in the period', () => {
    const stops = [
      { cause: 'the e2e test of / failed on main', date: '2026-12-01' },
      { cause: 'a secret in a log line', date: '2026-12-10' },
    ]

    expect(countStops(stops, '2026-12-01', '2026-12-31')).toBe(2)
  })

  it.each([
    {
      date: '2026-11-30',
      name: 'skips a stop one day before the start',
      want: 0,
    },
    { date: '2026-12-01', name: 'counts a stop on the first day', want: 1 },
    { date: '2026-12-31', name: 'counts a stop on the last day', want: 1 },
    { date: '2027-01-01', name: 'skips a stop one day after the end', want: 0 },
  ])('$name', ({ date, want }) => {
    const stops = [{ cause: 'a flaky test on main', date }]

    expect(countStops(stops, '2026-12-01', '2026-12-31')).toBe(want)
  })

  it('counts 0 stops in an empty record', () => {
    expect(countStops([], '2026-12-01', '2026-12-31')).toBe(0)
  })
})

describe('stopProblems', () => {
  it('accepts a stop with a past date and a cause', () => {
    const stops = [{ cause: 'a flaky test on main', date: '2026-12-13' }]

    expect(stopProblems(stops, '2026-12-13')).toStrictEqual([])
  })

  it.each([
    {
      name: 'refuses a stop with no cause',
      stop: { cause: ' ', date: '2026-12-01' },
      want: 'stop 2 of the record has no cause. Rule HPT-07.',
    },
    {
      name: 'refuses a stop with a number as its cause',
      stop: { cause: 42, date: '2026-12-01' },
      want: 'stop 2 of the record has no cause. Rule HPT-07.',
    },
    {
      name: 'refuses an empty item',
      stop: null,
      want: 'stop 2 of the record has no cause. Rule HPT-07.',
    },
    {
      name: 'refuses a stop with no date',
      stop: { cause: 'a flaky test on main' },
      want: 'stop 2 of the record has the date , which is not a past day as YYYY-MM-DD. Rule HPT-07.',
    },
    {
      name: 'refuses a stop one day after today',
      stop: { cause: 'a flaky test on main', date: '2026-12-14' },
      want: 'stop 2 of the record has the date 2026-12-14, which is not a past day as YYYY-MM-DD. Rule HPT-07.',
    },
    {
      name: 'refuses a day that the calendar does not have',
      stop: { cause: 'a flaky test on main', date: '2026-02-31' },
      want: 'stop 2 of the record has the date 2026-02-31, which is not a past day as YYYY-MM-DD. Rule HPT-07.',
    },
  ])('$name', ({ stop, want }) => {
    const good = { cause: 'a secret in a log line', date: '2026-12-10' }

    expect(stopProblems([good, stop], '2026-12-13')).toStrictEqual([want])
  })
})

describe('stopWarnings', () => {
  const quiet =
    'warning: the record holds 0 line stops from 2026-01-31 to 2026-03-01. A rule that never stops the work is a rule that no one checks. Rule HPT-07.'

  it('warns at an empty record', () => {
    expect(stopWarnings([], '2026-03-01', 30)).toStrictEqual([quiet])
  })

  it.each([
    {
      date: '2026-01-30',
      name: 'warns at a stop one day before the 30 days',
      want: [quiet],
    },
    {
      date: '2026-01-31',
      name: 'accepts a stop on the first of the 30 days',
      want: [],
    },
    { date: '2026-03-01', name: 'accepts a stop today', want: [] },
  ])('$name', ({ date, want }) => {
    const stops = [{ cause: 'a flaky test on main', date }]

    expect(stopWarnings(stops, '2026-03-01', 30)).toStrictEqual(want)
  })
})
