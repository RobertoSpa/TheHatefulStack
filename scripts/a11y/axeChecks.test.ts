import { axeOutcome, type AxeReport, axeRulesOf } from './axeChecks.ts'
import { describe, expect, it } from 'vitest'

const RULES_TEXT = [
  '- **NAME-01 (M, proven, WCAG 1.1.1).** Each image has a text alternative. Test: `eslint-plugin-jsx-a11y` rule `alt-text`, and `pnpm a11y:axe` rules `image-alt` and `role-img-alt`.',
  '- **NAV-01 (M, proven, WCAG 1.3.1).** Each route has one `main` landmark. Test: `pnpm a11y:axe` rule `landmark-one-main`, and `html-validate` rule `unique-landmark`.',
  '- **KEY-01 (M, attested, WCAG 2.1.1).** A person checks it. Test: `pnpm a11y:axe` rule `scrollable-region-focusable`.',
  '- **FORM-10 (M, proven, WCAG 1.3.1).** A group of fields has a legend. Test: `axe-core`.',
].join('\n')

const reportOf = (
  violations: string[],
  incomplete: string[] = [],
): AxeReport => ({ routes: { '/': { incomplete, violations } } })

describe('axeRulesOf', () => {
  it('maps each axe rule that a proven Test field names after the script to that rule', () => {
    expect(axeRulesOf(RULES_TEXT)).toStrictEqual(
      new Map([
        ['image-alt', 'NAME-01'],
        ['landmark-one-main', 'NAV-01'],
        ['role-img-alt', 'NAME-01'],
      ]),
    )
  })

  it('maps no rule when no proven Test field names the script', () => {
    expect(
      axeRulesOf(
        '- **FORM-10 (M, proven, WCAG 1.3.1).** A legend. Test: `axe-core`.',
      ),
    ).toStrictEqual(new Map())
  })
})

describe('axeOutcome', () => {
  const rules = axeRulesOf(RULES_TEXT)

  it('refuses a violation of a mapped axe rule and names the rule', () => {
    expect(axeOutcome(reportOf(['image-alt']), rules, true)).toStrictEqual({
      notes: ['1 routes read'],
      problems: [
        'the route / breaks the axe rule image-alt. Correct the markup of the route. Rule NAME-01.',
      ],
    })
  })

  it('notes a violation of an axe rule that no proven rule names', () => {
    expect(
      axeOutcome(reportOf(['page-has-heading-one']), rules, true),
    ).toStrictEqual({
      notes: [
        '1 routes read',
        'the route / breaks the axe rule page-has-heading-one, which no proven rule names',
      ],
      problems: [],
    })
  })

  it('refuses an incomplete result of a mapped axe rule when the policy says so', () => {
    expect(
      axeOutcome(reportOf([], ['landmark-one-main']), rules, true),
    ).toStrictEqual({
      notes: ['1 routes read'],
      problems: [
        'the route / gives an incomplete result for the axe rule landmark-one-main of NAV-01. A person reads the route. Rule EV-03.',
      ],
    })
  })

  it('notes an incomplete result when the policy does not refuse it', () => {
    expect(
      axeOutcome(reportOf([], ['landmark-one-main']), rules, false),
    ).toStrictEqual({
      notes: [
        '1 routes read',
        'the route / gives an incomplete result for the axe rule landmark-one-main of NAV-01',
      ],
      problems: [],
    })
  })
})
