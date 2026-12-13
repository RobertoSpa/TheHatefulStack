import { type Outcome } from '../gates.ts'
import { readText } from '../io.ts'
import { runSuite } from '../suite.ts'
import { axeOutcome, type AxeReport, axeRulesOf } from './axeChecks.ts'
import { type Policy } from './policyChecks.ts'
import assert from 'node:assert'

export const AXE_REPORT = 'reports/axe.json'
const AXE_SUITE = 'e2e/axe.e2e.ts'
const RULES_PATH = 'docs/agents/accessibility.md'

// The suite runs axe on each route, and this gate judges the report against the Test fields.
export const checkAxe = (policy: Policy): Outcome => {
  assert(policy.axe.tags.length > 0)
  assert(typeof policy.axe.incomplete_is_a_refusal === 'boolean')

  const rules = axeRulesOf(readText(RULES_PATH))
  const run = runSuite(AXE_SUITE, AXE_REPORT)

  assert(rules.size > 0, `${RULES_PATH} names no axe rule after pnpm a11y:axe`)

  if (run.kind !== 'passed') {
    const named = [...new Set(rules.values())].toSorted().join(', ')

    return {
      notes: [],
      problems: [
        `${run.summary}, so no axe result exists. Correct the first failure of the suite output below. Rules ${named}.`,
        ...run.output,
      ],
    }
  }

  const report = JSON.parse(readText(AXE_REPORT)) as AxeReport

  assert(typeof report.routes === 'object')

  return axeOutcome(report, rules, policy.axe.incomplete_is_a_refusal)
}
