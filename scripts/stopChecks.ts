import { isCalendarDay } from './attestChecks.ts'
import assert from 'node:assert'

// A YAML file that a person edits can hold a number or an empty item.
export type Stop = null | {
  cause?: number | string
  date?: number | string
}

const STOPS_MAX = 100_000

const problemsOf = (stop: Stop, number: number, today: string): string[] => {
  assert(number >= 1)
  assert(isCalendarDay(today))

  const date = String(stop?.date ?? '')
  const cause = stop?.cause

  if (typeof cause !== 'string' || cause.trim().length === 0) {
    return [`stop ${number} of the record has no cause. Rule HPT-07.`]
  }

  if (isCalendarDay(date) && date <= today) {
    return []
  }

  return [
    `stop ${number} of the record has the date ${date}, which is not a past day as YYYY-MM-DD. Rule HPT-07.`,
  ]
}

export const stopProblems = (stops: Stop[], today: string): string[] => {
  assert(Array.isArray(stops))
  assert(stops.length <= STOPS_MAX)

  const problems = stops.flatMap((stop, index) =>
    problemsOf(stop, index + 1, today),
  )

  assert(problems.length <= stops.length)

  return problems
}

export const countStops = (stops: Stop[], from: string, to: string): number => {
  assert(isCalendarDay(from))
  assert(isCalendarDay(to))
  assert(from <= to)
  assert(stops.length <= STOPS_MAX)

  const count = stops.filter(
    (stop) =>
      String(stop?.date ?? '') >= from && String(stop?.date ?? '') <= to,
  ).length

  assert(count <= stops.length)

  return count
}
