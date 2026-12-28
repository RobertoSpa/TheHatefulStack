import { fuzzRoute } from '../scripts/a11y/fuzz.ts'
import { FUZZ_REPORT, type FuzzReport } from '../scripts/a11y/fuzzGate.ts'
import { recordPathsOf } from '../scripts/a11y/golden.ts'
import { goldenFileOf } from '../scripts/a11y/goldenChecks.ts'
import { type Policy } from '../scripts/a11y/policyChecks.ts'
import { readText } from '../scripts/io.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const RUN_MS_MAX = 600_000

const policy = readPolicy<Policy>(POLICY_PATHS.a11y)
const routes: FuzzReport['routes'] = {}

assert(policy.fuzz.keys.length > 0)
assert(policy.fuzz.steps_per_route > 0)

for (const path of recordPathsOf(policy.criticality.file)) {
  test(`the fuzz run presses ${policy.fuzz.steps_per_route} keys on ${path}`, async ({
    browser,
  }) => {
    test.setTimeout(RUN_MS_MAX)

    const golden = readText(goldenFileOf(policy.golden.focus_directory, path))
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const problems = await fuzzRoute(context, path, golden, {
      contrastMin: policy.focus.contrast_min,
      invariants: policy.fuzz.invariants,
      keys: policy.fuzz.keys,
      seed: policy.fuzz.seed,
      stepsCount: policy.fuzz.steps_per_route,
    })

    await context.close()

    routes[path] = problems

    expect(new Set(problems).size).toBe(problems.length)
  })
}

test.afterAll(() => {
  mkdirSync(dirname(FUZZ_REPORT), { recursive: true })
  writeFileSync(FUZZ_REPORT, JSON.stringify({ routes }, null, 2))
})
