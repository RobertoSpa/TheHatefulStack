import { type Outcome } from '../gates.ts'
import assert from 'node:assert'

// The axe rule ids of each route. The suite e2e/axe.e2e.ts writes it, and the gate axe reads it.
export type AxeReport = { routes: Record<string, AxeRoute> }
export type AxeRoute = { incomplete: string[]; violations: string[] }

const SCRIPT_SPAN = '`pnpm a11y:axe`'
const CLAUSE_END = ', and '
const PROVEN_TEST =
  /^- \*\*([A-Z]+-\d{2}) \([AMR], proven[^)]*\)\.\*\* .*Test: (.*)$/u
const CODE_SPAN = /`([^`]+)`/gu
const LINES_MAX = 100_000
const ROUTES_MAX = 1_000

// The axe rules of one line: the code spans after the script, up to the next ", and ".
const lineAxeRulesOf = (line: string): string[] => {
  assert(!line.includes('\n'))

  const parts = PROVEN_TEST.exec(line)

  if (parts === null) {
    return []
  }

  const test = parts[2] ?? ''
  const start = test.indexOf(SCRIPT_SPAN)

  if (start < 0) {
    return []
  }

  const rest = test.slice(start + SCRIPT_SPAN.length)
  const end = rest.indexOf(CLAUSE_END)
  const clause = end < 0 ? rest : rest.slice(0, end)
  const ids = [...clause.matchAll(CODE_SPAN)].map((match) => match[1] ?? '')

  assert(ids.every((id) => id.length > 0))

  return ids
}

export const axeRulesOf = (rulesText: string): Map<string, string> => {
  assert(rulesText.length > 0)

  const lines = rulesText.split('\n')
  const rules = new Map<string, string>()

  assert(lines.length <= LINES_MAX)

  for (const line of lines) {
    const rule = PROVEN_TEST.exec(line)?.[1] ?? ''

    for (const id of lineAxeRulesOf(line)) {
      assert(rule.length > 0)
      rules.set(id, rule)
    }
  }

  assert(rules.size <= LINES_MAX)

  return rules
}

const violationOutcome = (
  path: string,
  violations: string[],
  rules: Map<string, string>,
): Outcome => {
  assert(path.startsWith('/'))
  assert(Array.isArray(violations))

  const notes: string[] = []
  const problems: string[] = []

  for (const id of violations) {
    const rule = rules.get(id)

    if (rule === undefined) {
      notes.push(
        `the route ${path} breaks the axe rule ${id}, which no proven rule names`,
      )
    } else {
      problems.push(
        `the route ${path} breaks the axe rule ${id}. Correct the markup of the route. Rule ${rule}.`,
      )
    }
  }

  assert(notes.length + problems.length === violations.length)

  return { notes, problems }
}

// Rule EV-03. An incomplete result is a no-go while the policy key incomplete_is_a_refusal is true.
const incompleteOutcome = (
  path: string,
  incomplete: string[],
  rules: Map<string, string>,
  incompleteIsRefusal: boolean,
): Outcome => {
  assert(path.startsWith('/'))
  assert(Array.isArray(incomplete))

  const lines = incomplete
    .filter((id) => rules.has(id))
    .map(
      (id) =>
        `the route ${path} gives an incomplete result for the axe rule ${id} of ${rules.get(id)}`,
    )

  assert(lines.length <= incomplete.length)

  if (incompleteIsRefusal) {
    return {
      notes: [],
      problems: lines.map(
        (line) => `${line}. A person reads the route. Rule EV-03.`,
      ),
    }
  }

  return { notes: lines, problems: [] }
}

export const axeOutcome = (
  report: AxeReport,
  rules: Map<string, string>,
  incompleteIsRefusal: boolean,
): Outcome => {
  const routes = Object.entries(report.routes)

  assert(routes.length > 0, 'the axe report holds no route')
  assert(routes.length <= ROUTES_MAX)

  const outcomes = routes.flatMap(([path, route]) => [
    violationOutcome(path, route.violations, rules),
    incompleteOutcome(path, route.incomplete, rules, incompleteIsRefusal),
  ])
  const notes = [
    `${routes.length} routes read`,
    ...outcomes.flatMap((outcome) => outcome.notes),
  ]
  const problems = outcomes.flatMap((outcome) => outcome.problems)

  assert(notes.length >= 1)

  return { notes, problems }
}
