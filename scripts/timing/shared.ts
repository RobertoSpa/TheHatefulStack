import { type Schedule } from '../schedule.ts'
import assert from 'node:assert'

export type Policy = {
  deviation: { file: string; max_days: number }
  gates: string[]
  lab: {
    interaction_threshold_ms: number
    report: string
    runs: number
    suite: string
  }
  limits: { inp_ms: number; lcp_ms: number }
  routes: { file: string }
  schedule?: Schedule
  version: number
}
export type Report = { routes: Record<string, Sample[]> }
// control is the visible text of the control that the suite presses. Rule LAB-03.
export type RouteRecord = { control?: string; path: string }
// One load of one route. lcp_ms is null when the route painted no content.
export type Sample = { inp_ms: number; lcp_ms: null | number }

export const RULES_PATH = 'docs/agents/timing.md'

const IDENTIFIER = /^[A-Z]+-\d{2}$/u
const IMPERATIVE = /^[A-Z][a-z]+ /u
const PROBLEM_MAX = 1_000

// Rule TSOT-05. Each problem line is a symptom, one action, and the rule.
export const problem = (
  symptom: string,
  action: string,
  rule: string,
): string => {
  assert(symptom.length > 0)
  assert(!symptom.endsWith('.'))
  assert(IMPERATIVE.test(action), `the action ${action} is not an imperative`)
  assert(!action.endsWith('.'))
  assert(IDENTIFIER.test(rule))

  const line = `${symptom}. Do: ${action}. Rule ${rule}.`

  assert(line.length <= PROBLEM_MAX)

  return line
}
