import { policyIsolationProblems } from './policies.ts'
import { describe, expect, it } from 'vitest'

const RULES: Array<[string, string]> = [
  ['a11y/policy.yaml', 'ASOT-04'],
  ['exposure/policy.yaml', 'ESOT-04'],
  ['resilience/policy.yaml', 'RSOT-03'],
  ['security/policy.yaml', 'SOT-04'],
  ['timing/policy.yaml', 'TSOT-04'],
]

describe('policyIsolationProblems', () => {
  it.each(RULES)('refuses %s with a source file', (policy, rule) => {
    const changed = [policy, 'src/app/main.tsx']

    expect(policyIsolationProblems([policy], changed)).toStrictEqual([
      `${policy} changes with 1 other file. It is its own pull request. Rule ${rule}.`,
    ])
  })

  it.each(RULES)('accepts %s on the base as the only change', (policy) => {
    expect(policyIsolationProblems([policy], [policy])).toStrictEqual([])
  })

  it.each(RULES)('accepts a new %s that comes with other files', (policy) => {
    expect(
      policyIsolationProblems([], [policy, 'src/app/main.tsx']),
    ).toStrictEqual([])
  })

  it('accepts a source change with no policy file', () => {
    const changed = ['src/app/main.tsx', 'README.md']

    expect(
      policyIsolationProblems(['src/app/main.tsx'], changed),
    ).toStrictEqual([])
  })

  it('leaves the bundle policy to pnpm bundle', () => {
    const changed = ['bundle/policy.yaml', 'src/app/main.tsx']

    expect(policyIsolationProblems(changed, changed)).toStrictEqual([])
  })

  it('names each policy file when all of them change together', () => {
    const changed = [
      ...RULES.map(([policy]) => policy),
      'src/app/main.tsx',
      'README.md',
    ]

    expect(policyIsolationProblems(changed, changed)).toStrictEqual(
      RULES.map(
        ([policy, rule]) =>
          `${policy} changes with ${RULES.length + 1} other files. It is its own pull request. Rule ${rule}.`,
      ),
    )
  })
})
