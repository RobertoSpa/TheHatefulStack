import { announcementOf } from '../scripts/a11y/announce.ts'
import {
  openRoute,
  stopNameOf,
  STOPS_MAX,
  walkFocus,
} from '../scripts/a11y/focus.ts'
import { treePathsOf } from '../scripts/a11y/golden.ts'
import { type Policy } from '../scripts/a11y/policyChecks.ts'
import { GOLDEN_REPORT, type GoldenReport } from '../scripts/a11y/tree.ts'
import { readRoute } from '../scripts/a11y/treeRoute.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { stringify } from 'yaml'

const RUN_MS_MAX = 600_000

const policy = readPolicy<Policy>(POLICY_PATHS.a11y)
const routes: GoldenReport['routes'] = {}

assert(policy.golden.aria_directory.length > 0)
assert(policy.golden.focus_directory.length > 0)

for (const path of treePathsOf(policy.criticality.file)) {
  test(`the suite reads the accessibility tree, the focus order, the announcement, and the browser rules of ${path}`, async ({
    browser,
  }) => {
    test.setTimeout(RUN_MS_MAX)

    const context = await browser.newContext({
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const focusPage = await openRoute(await context.newPage(), path)
    const aria = await focusPage.page.locator('body').ariaSnapshot()
    const markup = await focusPage.page.content()
    const names: string[] = []

    await walkFocus(focusPage, 'Tab', async () => {
      names.push(await stopNameOf(focusPage.page))
    })

    const announce = await announcementOf(await context.newPage(), path)

    await context.close()

    const reading = await readRoute(path, policy, (options) =>
      browser.newContext(options),
    )

    routes[path] = {
      ...reading,
      announce: stringify(announce),
      aria,
      focus: stringify(names),
      markup,
    }

    expect(names.length).toBeLessThan(STOPS_MAX)
  })
}

test.afterAll(() => {
  mkdirSync(dirname(GOLDEN_REPORT), { recursive: true })
  writeFileSync(GOLDEN_REPORT, JSON.stringify({ routes }, null, 2))
})
