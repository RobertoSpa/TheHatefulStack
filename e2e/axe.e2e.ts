import { AXE_REPORT } from '../scripts/a11y/axe.ts'
import { type AxeRoute } from '../scripts/a11y/axeChecks.ts'
import { type Policy } from '../scripts/a11y/policyChecks.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { routePathsOf } from '../scripts/routes.ts'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import axe from 'axe-core'
import assert from 'node:assert'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const policy = readPolicy<Policy>(POLICY_PATHS.a11y)
const paths = routePathsOf()
const routes: Record<string, AxeRoute> = {}

assert(policy.axe.tags.length > 0)
assert(paths.length > 0)

for (const path of paths) {
  test(`axe reads ${path} with the tags of the policy`, async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()

    await page.goto(path, { waitUntil: 'networkidle' })

    const result = await new AxeBuilder({ axeSource: axe.source, page })
      .withTags(policy.axe.tags)
      .disableRules(policy.axe.rules_disabled)
      .analyze()

    await context.close()

    routes[path] = {
      incomplete: result.incomplete.map((rule) => rule.id),
      violations: result.violations.map((rule) => rule.id),
    }

    expect(result.passes.length).toBeGreaterThan(0)
  })
}

test.afterAll(() => {
  mkdirSync(dirname(AXE_REPORT), { recursive: true })
  writeFileSync(AXE_REPORT, JSON.stringify({ routes }, null, 2))
})
