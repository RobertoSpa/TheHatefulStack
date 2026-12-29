import { type Policy } from '../scripts/bundle/shared.ts'
import { POLICY_PATHS, readPolicy } from '../scripts/policies.ts'
import { readRecords } from '../scripts/routes.ts'
import {
  routeStatesOf,
  STATES_PATH,
  type StatesRecord,
} from '../scripts/states.ts'
import { narrowControlsOf } from './controlSize.ts'
import { freezeClock, openState } from './openState.ts'
import { expect, test } from '@playwright/test'
import assert from 'node:assert'

const ROUTES_MAX = 100
const LONG = 'The Legend of Zelda: Twilight Princess'

const policy = readPolicy<Policy>(POLICY_PATHS.bundle)
const states = routeStatesOf(
  readRecords<StatesRecord>(STATES_PATH),
  policy.routes.map((route) => route.path),
)

assert(policy.routes.length > 0)
assert(policy.routes.length <= ROUTES_MAX)

// A test with no tag runs in the desktop project, and a test with the tag runs in the phone project.
for (const { size, tag } of [
  { size: 'desktop', tag: [] },
  { size: 'phone', tag: '@phone' },
]) {
  for (const { path } of policy.routes) {
    test(
      `each control of ${path} shows its value at the ${size} width`,
      { tag },
      async ({ page }) => {
        await freezeClock(page)
        await page.goto(path)

        expect(await narrowControlsOf(page)).toEqual([])
      },
    )
  }

  for (const { path, state } of states) {
    test(
      `each control of the state ${state.name} of ${path} shows its value at the ${size} width`,
      { tag },
      async ({ page }) => {
        await openState(page, path, state)

        expect(await narrowControlsOf(page)).toEqual([])
      },
    )
  }
}

for (const { control, name, title } of [
  {
    control: `<select aria-label="Platform" style="width: 26px"><option>Wii<option>${LONG}</select>`,
    name: 'combobox "Platform"',
    title: 'a select narrower than its widest entry, with a short entry on',
  },
  {
    control: `<div style="display: flex; width: 90px"><select aria-label="Platform" style="min-width: 0; transition: width 1s"><option>${LONG}</select></div>`,
    name: 'combobox "Platform"',
    title: 'a select that its flex row makes narrow',
  },
  {
    control: `<label>Game <input value="${LONG}" style="width: 80px"></label>`,
    name: 'textbox "Game"',
    title: 'an input with a value wider than the field',
  },
  {
    control: `<input type="date" aria-label="Beaten" value="2026-01-15" style="width: 40px">`,
    name: 'Beaten',
    title: 'a date input narrower than its date',
  },
  {
    control: `<input type="submit" value="${LONG}" style="width: 40px">`,
    name: `button "${LONG}"`,
    title: 'a submit input narrower than its text',
  },
  {
    control: `<button style="width: 40px; white-space: nowrap">${LONG}</button>`,
    name: `button "${LONG}"`,
    title: 'a button narrower than its text',
  },
  {
    control: `<button style="width: 90px"><span style="display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">${LONG}</span></button>`,
    name: `button "${LONG}"`,
    title: 'a button that cuts its text in a child',
  },
  {
    control: `<button style="white-space: nowrap; width: 40px"><span style="overflow: hidden">${LONG}</span></button>`,
    name: `button "${LONG}"`,
    title: 'a button narrower than the text of an inline child',
  },
  {
    control: `<button style="display: flex; justify-content: flex-end; overflow: hidden; white-space: nowrap; width: 60px">${LONG}</button>`,
    name: `button "${LONG}"`,
    title: 'a button that cuts its text on the left',
  },
  {
    control: `<button style="border: 0; padding: 0; white-space: nowrap">Save the game</button><script>
      const button = document.querySelector('button')
      button.style.width = button.getBoundingClientRect().width - 1.1 + 'px'
    </script>`,
    name: 'button "Save the game"',
    title: 'a button 1.1 px narrower than its text',
  },
  {
    control: `<script>setTimeout(() => {
      document.querySelector('main').innerHTML = '<button style="white-space: nowrap; width: 20px">Late</button>'
    }, 900)</script><script>setTimeout(() => { document.title = 'Loading' }, 450)</script>`,
    name: 'button "Late"',
    title: 'a narrow button that the page draws late',
  },
]) {
  test(`the size rule fails with the name of ${title}`, async ({ page }) => {
    await page.route('**/form', async (route) => {
      await route.fulfill({
        body: `<!doctype html><title>Form</title><main>${control}</main>`,
        contentType: 'text/html',
      })
    })
    await page.goto('/form')

    const narrow = await narrowControlsOf(page)

    expect(narrow).toHaveLength(1)
    expect(narrow[0]).toContain(name)
  })
}

test('the size rule passes when each control is wide enough for its value', async ({
  page,
}) => {
  await page.route('**/form', async (route) => {
    await route.fulfill({
      body: `<!doctype html><title>Form</title><main>
        <select aria-label="Platform"><option>Wii<option>${LONG}</select>
        <select aria-label="Padded" style="padding: 9px; border: 3px solid"><option>${LONG}</select>
        <select aria-label="Whole row" style="width: 100%"><option>Wii</select>
        <input aria-label="Game" value="${LONG}" style="width: 400px; padding: 9px">
        <input aria-label="Empty" style="width: 20px">
        <input aria-label="Beaten" type="date" value="2026-01-15">
        <input aria-label="Owned" type="checkbox" style="width: 10px">
        <input aria-label="Hours" type="range" style="width: 40px">
        <input type="submit" value="Save">
        <button>Save</button>
        <button style="display: flex">
          <span>Save</span>
          <span hidden>Saved</span>
        </button>
        <button id="limit" style="border: 0; padding: 0; white-space: nowrap">Save the game</button>
        <button style="position: relative; width: 100px">Inbox<span style="position: absolute; right: -8px">3</span></button>
        <button style="position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; white-space: nowrap">Skip</button>
        <button style="width: 90px">The Legend of Zelda</button>
        <button><span style="position: absolute; width: 1px; height: 1px; overflow: hidden; white-space: nowrap">Delete the game</span>x</button>
        <select aria-label="Hidden" style="display: none; width: 26px"><option>${LONG}</select>
      </main><script>
        const limit = document.querySelector('#limit')
        limit.style.width = limit.getBoundingClientRect().width - 0.9 + 'px'
      </script>`,
      contentType: 'text/html',
    })
  })
  await page.goto('/form')

  expect(await narrowControlsOf(page)).toEqual([])
})

test('the size rule measures with the font that loads late', async ({
  page,
}) => {
  await page.route('**/form', async (route) => {
    await route.fulfill({
      body: `<!doctype html><title>Form</title><main></main><script>
        const main = document.querySelector('main')
        main.innerHTML = '<input aria-label="Game" value="Metroid Prime" style="width: 130px; font-size: 16px">'
        Object.defineProperty(document.fonts, 'ready', { value: new Promise((resolve) => {
          setTimeout(() => { main.firstChild.style.fontSize = '40px'; resolve(document.fonts) }, 1500)
        }) })
      </script>`,
      contentType: 'text/html',
    })
  })
  await page.goto('/form')

  const narrow = await narrowControlsOf(page)

  expect(narrow).toHaveLength(1)
  expect(narrow[0]).toContain('textbox "Game"')
})
