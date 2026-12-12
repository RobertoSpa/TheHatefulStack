import { baselineNameOf } from '../scripts/baselines.ts'
import { type Policy } from '../scripts/bundle/shared.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'

const ROUTES_MAX = 100

const policy = readPolicy<Policy>(POLICY_PATHS.bundle)

assert(policy.routes.length > 0)
assert(policy.routes.length <= ROUTES_MAX)

for (const route of policy.routes) {
  test(`the route ${route.path} renders as its baseline`, async ({ page }) => {
    await page.goto(route.path)

    await expect(page).toHaveScreenshot(baselineNameOf(route.path), {
      animations: 'disabled',
      fullPage: true,
    })
  })
}
