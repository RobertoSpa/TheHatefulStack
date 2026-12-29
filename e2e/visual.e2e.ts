import visualConfig from '../playwright.visual.config.ts'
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
import { execFileSync, spawn } from 'node:child_process'

const ROUTES_MAX = 100
const BROWSER_PORT = '4180'
const SPARE_PORT = '4181'
const CONTAINER_STOP_MS_MAX = 10_000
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

const spareContainer = (): string =>
  execFileSync(
    'docker',
    ['ps', '--quiet', '--filter', `publish=${SPARE_PORT}`],
    { encoding: 'utf8' },
  ).trim()

test('no browser container stays after SIGKILL stops its Docker client', async () => {
  const browserServer = [visualConfig.webServer ?? []]
    .flat()
    .find((server) => server.command.startsWith('docker run'))

  assert(browserServer !== undefined)
  assert(browserServer.command.includes(BROWSER_PORT))

  const client = spawn(
    browserServer.command.replaceAll(BROWSER_PORT, SPARE_PORT),
    { detached: true, shell: true, stdio: ['pipe', 'ignore', 'ignore'] },
  )

  assert(client.pid !== undefined)

  await expect(async () => {
    await fetch(`http://127.0.0.1:${SPARE_PORT}/`)
  }).toPass()

  const container = spareContainer()

  expect(container).not.toBe('')

  process.kill(-client.pid, 'SIGKILL')

  try {
    await expect
      .poll(spareContainer, { timeout: CONTAINER_STOP_MS_MAX })
      .toBe('')
  } finally {
    if (spareContainer() === container) {
      execFileSync('docker', ['stop', container])
    }
  }
})
