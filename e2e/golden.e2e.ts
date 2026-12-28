import {
  openRoute,
  stopNameOf,
  STOPS_MAX,
  walkFocus,
} from '../scripts/a11y/focus.ts'
import { recordPathsOf } from '../scripts/a11y/golden.ts'
import { type Policy } from '../scripts/a11y/policyChecks.ts'
import { GOLDEN_REPORT, type GoldenReport } from '../scripts/a11y/tree.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { stringify } from 'yaml'

const policy = readPolicy<Policy>(POLICY_PATHS.a11y)
const routes: GoldenReport['routes'] = {}

assert(policy.golden.aria_directory.length > 0)
assert(policy.golden.focus_directory.length > 0)

for (const path of recordPathsOf(policy.criticality.file)) {
  test(`the suite reads the accessibility tree and the focus order of ${path}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const focusPage = await openRoute(await context.newPage(), path)
    const aria = await focusPage.page.locator('body').ariaSnapshot()
    const names: string[] = []

    await walkFocus(focusPage, 'Tab', async () => {
      names.push(await stopNameOf(focusPage.page))
    })

    await context.close()

    routes[path] = { aria, focus: stringify(names) }

    expect(names.length).toBeLessThan(STOPS_MAX)
  })
}

test.afterAll(() => {
  mkdirSync(dirname(GOLDEN_REPORT), { recursive: true })
  writeFileSync(GOLDEN_REPORT, JSON.stringify({ routes }, null, 2))
})
