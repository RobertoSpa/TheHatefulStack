import { baselineNameOf } from '../scripts/baselines.ts'
import { type Policy } from '../scripts/bundle/shared.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { readRecords } from '../scripts/routes.ts'
import {
  routeStatesOf,
  STATES_PATH,
  type StatesRecord,
} from '../scripts/states.ts'
import { freezeClock, openState } from './openState.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'

const ROUTES_MAX = 100
const SCREENSHOT = { animations: 'disabled', fullPage: true } as const

const policy = readPolicy<Policy>(POLICY_PATHS.bundle)
const states = routeStatesOf(
  readRecords<StatesRecord>(STATES_PATH),
  policy.routes.map((route) => route.path),
)

assert(policy.routes.length > 0)
assert(policy.routes.length <= ROUTES_MAX)

for (const route of policy.routes) {
  test(`the route ${route.path} renders as its baseline`, async ({ page }) => {
    await freezeClock(page)
    await page.goto(route.path)

    await expect(page).toHaveScreenshot(baselineNameOf(route.path), SCREENSHOT)
  })
}

for (const { path, state } of states) {
  test(`the state ${state.name} of ${path} renders as its baseline`, async ({
    page,
  }) => {
    await openState(page, path, state)

    await expect(page).toHaveScreenshot(
      baselineNameOf(path, state.name),
      SCREENSHOT,
    )
  })
}
