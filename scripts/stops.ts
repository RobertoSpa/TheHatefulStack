import { readStops } from './attest.ts'
import { isCalendarDay } from './attestChecks.ts'
import { today } from './io.ts'
import { POLICY_PATHS, readPolicy } from './policies.ts'
import { type Policy } from './security/policyChecks.ts'
import { countStops, stopProblems, stopWarnings } from './stopChecks.ts'
import assert from 'node:assert'

const USAGE =
  'usage: pnpm stops <FROM> <TO>, two days as YYYY-MM-DD, for example pnpm stops 2026-01-01 2026-12-31'

const main = (argv: string[]): number => {
  assert(Array.isArray(argv))
  assert(argv.length < 100)

  const from = argv[0] ?? ''
  const to = argv[1] ?? ''

  if (!(isCalendarDay(from) && isCalendarDay(to) && from <= to)) {
    console.log(USAGE)

    return 1
  }

  const { stops: file, stops_days: days } = readPolicy<Policy>(
    POLICY_PATHS.security,
  ).attestation

  assert(file !== undefined, 'attestation.stops names no file')
  assert(days !== undefined, 'attestation.stops_days names no count of days')

  const read = readStops(file)
  const problems = [...read.problems, ...stopProblems(read.stops, today())]

  if (problems.length > 0) {
    console.log(problems.join('\n'))

    return 1
  }

  console.log(countStops(read.stops, from, to))

  for (const warning of stopWarnings(read.stops, today(), days)) {
    console.warn(warning)
  }

  return 0
}

process.exitCode = main(process.argv.slice(2))
