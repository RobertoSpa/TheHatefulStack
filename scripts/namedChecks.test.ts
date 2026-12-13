import { missingCheckProblems } from './namedChecks.ts'
import { describe, expect, it } from 'vitest'

describe('missingCheckProblems', () => {
  const world = {
    eslintRules: new Set(['resilient/require-boundary']),
    scripts: new Set(['security:policy']),
    tracked: [
      'eslint-rules/requireBoundary.js',
      'package.json',
      'src/main.tsx',
    ],
  }
  const sourceOf = (line: string) => [
    { file: 'docs/agents/resilience.md', text: `${line}\n` },
  ]

  it('refuses rule NET-01, whose ESLint rule file does not exist', () => {
    const line =
      '- **NET-01 (M, proven).** Each call of `fetch` passes `AbortSignal.timeout(network.timeout_ms)`. Cause: AWS. Test: `eslint-rules/requireFetchTimeout.js`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'NET-01 names eslint-rules/requireFetchTimeout.js in its Test field, and no tracked file or folder has that path. Rule DOC-04.',
      ],
    )
  })

  it('refuses a package script that package.json does not hold', () => {
    const line =
      '- **REL-01 (M, proven).** The release has an SBOM. Cause: the cause. Test: `pnpm sbom` on each tag.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'REL-01 names pnpm sbom in its Test field, and package.json has no script sbom. Rule DOC-04.',
      ],
    )
  })

  it('refuses an ESLint rule of a known plugin that no block turns on', () => {
    const line =
      '- **NET-09 (M, proven).** The rule. Cause: the cause. Test: `resilient/require-fetch-timeout`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'NET-09 names resilient/require-fetch-timeout in its Test field, and no block of eslint.config.js turns that ESLint rule on. Rule DOC-04.',
      ],
    )
  })

  it('refuses a file name at the root that no tracked file has', () => {
    const line =
      '- **SOT-09 (M, proven).** The rule. Cause: the cause. Test: `pnpm-workspace.yaml`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'SOT-09 names pnpm-workspace.yaml in its Test field, and no tracked file or folder has that path. Rule DOC-04.',
      ],
    )
  })

  it('passes a path, a folder, a script, and an ESLint rule that exist', () => {
    const line =
      '- **BND-01 (M, proven).** The rule. Cause: the cause. Test: `eslint-rules/requireBoundary.js`, `src/`, `package.json`, `pnpm security:policy --strict`, and `resilient/require-boundary`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [],
    )
  })

  it('skips a rule of a layer that is not proven', () => {
    const line =
      '- **REL-02 (M, attested).** The rule. Cause: the cause. Test: `pnpm sbom`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [],
    )
  })

  it('skips a name that is not a path, a script, or an ESLint rule', () => {
    const line =
      '- **GROW-09 (M, proven).** The rule. Cause: the cause. Test: `git diff origin/main`, `axe-core`, `JSON.parse`, `.trivyignore`, and `pnpm security:policy`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [],
    )
  })

  it('reads the script after pnpm run', () => {
    const line =
      '- **SOT-07 (M, proven).** The rule. Cause: the cause. Test: `pnpm run sbom`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'SOT-07 names pnpm sbom in its Test field, and package.json has no script sbom. Rule DOC-04.',
      ],
    )
  })

  it('skips a pnpm command, a pnpm flag, and a glob', () => {
    const line =
      '- **SOT-06 (M, proven).** The rule. Cause: the cause. Test: `pnpm exec knip`, `pnpm -r test`, `src/**/*.ts`, and `package.json`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [],
    )
  })

  it('refuses rule FORM-10, whose Test field names no check', () => {
    const line =
      '- **FORM-10 (M, proven).** The rule. Cause: the cause. Test: `axe-core`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'FORM-10 names no package script, no tracked path, and no ESLint rule in its Test field. Rule DOC-04.',
      ],
    )
  })

  it('refuses a proven rule with no Test field', () => {
    const line = '- **FORM-11 (M, proven).** The rule. Cause: the cause.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [
        'FORM-11 names no package script, no tracked path, and no ESLint rule in its Test field. Rule DOC-04.',
      ],
    )
  })

  it('reads only the text after the word Test', () => {
    const line =
      '- **SOT-08 (M, proven).** The rule names `pnpm sbom`. Cause: the cause. Test: `pnpm security:policy`.'

    expect(missingCheckProblems(sourceOf(line), world, 'DOC-04')).toStrictEqual(
      [],
    )
  })
})
