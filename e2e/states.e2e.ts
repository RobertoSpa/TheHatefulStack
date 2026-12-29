import { openState } from './openState.ts'
import { expect, test } from '@playwright/test'

const PAGE = `<!doctype html>
<title>Games</title>
<main></main>
<script>
  const main = document.querySelector('main')
  const show = async () => {
    if (localStorage.getItem('app.token') !== 'fake') {
      main.textContent = 'Log in first'
      return
    }
    const { platforms } = await (await fetch('/api/platforms')).json()
    const list = '<ul>' + platforms.map((one) => '<li>' + one + '</li>').join('') + '</ul>'
    main.innerHTML = '<p>' + new Date().toISOString() + '</p><button>Edit</button>'
    main.querySelector('button').onclick = () => {
      main.innerHTML += '<button>Platform</button>'
      main.lastChild.onclick = () => { main.innerHTML += list }
    }
  }
  show()
</script>`

test('a state behind a sign-in and two clicks is open, with a frozen clock', async ({
  page,
}) => {
  await page.route('**/games', async (route) => {
    await route.fulfill({ body: PAGE, contentType: 'text/html' })
  })

  await openState(page, '/games', {
    answers: { '**/api/platforms': { platforms: ['Wii', 'PS1'] } },
    clicks: ['Edit', 'Platform'],
    name: 'edit-platform',
    storage: { 'app.token': 'fake' },
  })

  await expect(page.getByRole('listitem')).toHaveText(['Wii', 'PS1'])
  await expect(page.getByText('2026-01-15T12:00:00.000Z')).toBeVisible()
})

test('a click that signs out and loads the page again stays signed out', async ({
  page,
}) => {
  await page.route('**/account', async (route) => {
    await route.fulfill({
      body: `<!doctype html><title>Account</title><main></main><script>
        const main = document.querySelector('main')
        main.innerHTML = localStorage.getItem('app.token') === null ? 'Visitor' : '<button>Log out</button>'
        main.onclick = () => { localStorage.removeItem('app.token'); location.reload() }
      </script>`,
      contentType: 'text/html',
    })
  })

  await openState(page, '/account', {
    clicks: ['Log out'],
    name: 'signed-out',
    storage: { 'app.token': 'fake' },
  })

  await expect(page.getByRole('main')).toHaveText('Visitor')
})

test('a state with an answer that the page never requests is an error', async ({
  page,
}) => {
  await page.route('**/games', async (route) => {
    await route.fulfill({ body: PAGE, contentType: 'text/html' })
  })
  page.setDefaultTimeout(500)

  await expect(
    openState(page, '/games', {
      answers: { '**/api/platform': { platforms: [] } },
      name: 'wrong-address',
    }),
  ).rejects.toThrow('waiting for response "**/api/platform"')
})

test('a state with no sign-in shows the page of a visitor', async ({
  page,
}) => {
  await page.route('**/games', async (route) => {
    await route.fulfill({ body: PAGE, contentType: 'text/html' })
  })

  await openState(page, '/games', { clicks: ['Log in first'], name: 'visitor' })

  await expect(page.getByRole('main')).toHaveText('Log in first')
})
