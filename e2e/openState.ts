import { type State } from '../scripts/states.ts'
import { type Page } from '@playwright/test'
import assert from 'node:assert'

const FROZEN_TIME = '2026-01-15T12:00:00Z'

export const freezeClock = async (page: Page): Promise<void> => {
  await page.clock.setFixedTime(FROZEN_TIME)
}

// The script runs on each load. The mark keeps a sign-out before a second load.
const fillStorage = async (
  page: Page,
  storage: Record<string, string>,
): Promise<void> => {
  await page.addInitScript((values) => {
    if (sessionStorage.getItem('state-storage-filled') !== null) {
      return
    }

    sessionStorage.setItem('state-storage-filled', 'yes')

    for (const [key, value] of Object.entries(values)) {
      localStorage.setItem(key, value)
    }
  }, storage)
}

const clickThrough = async (
  page: Page,
  path: string,
  clicks: string[],
): Promise<void> => {
  await page.goto(path)

  for (const text of clicks) {
    await page.getByText(text, { exact: true }).click()
  }
}

export const openState = async (
  page: Page,
  path: string,
  state: State,
): Promise<void> => {
  assert(path.startsWith('/'))
  assert(state.name.length > 0)

  const answers = Object.entries(state.answers ?? {})

  await freezeClock(page)
  await fillStorage(page, state.storage ?? {})

  for (const [address, json] of answers) {
    await page.route(address, async (route) => {
      await route.fulfill({ json })
    })
  }

  // An answer that the page does not request is a wrong address, and the wait for it fails.
  await Promise.all([
    clickThrough(page, path, state.clicks ?? []),
    ...answers.map(([address]) => page.waitForResponse(address)),
  ])
}
