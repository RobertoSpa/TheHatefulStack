import { HtmlValidate, StaticConfigLoader } from 'html-validate'
import assert from 'node:assert'

// shortcut: a11y/policy.yaml names one rule by its old name, drop this map when the policy says no-dup-id.
const RENAMED_RULES = new Map([['duplicate-id', 'no-dup-id']])

// The source is a built file, or a route that a browser rendered.
export const markupProblems = async (
  source: string,
  html: string,
  rules: string[],
): Promise<string[]> => {
  assert(source.length > 0)
  assert(rules.length > 0)

  const validator = new HtmlValidate(
    new StaticConfigLoader({
      elements: ['html5'],
      root: true,
      rules: Object.fromEntries(
        rules.map((rule) => [RENAMED_RULES.get(rule) ?? rule, 'error']),
      ),
    }),
  )
  const report = await validator.validateString(html, source)
  const problems = report.results.flatMap(({ messages }) =>
    messages.map(
      ({ line, message, ruleId }) =>
        `${source}:${line} breaks the html-validate rule ${ruleId}: ${message}. Rule UI-07.`,
    ),
  )

  assert(report.valid === (problems.length === 0))

  return problems
}
