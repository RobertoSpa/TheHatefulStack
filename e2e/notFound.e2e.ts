import { expect, test } from '@playwright/test'

for (const tag of ['@desktop', '@phone']) {
  for (const path of ['/no-such-page', '/games/no-such-game']) {
    test(
      `when a visitor opens the unknown path ${path}, the not-found page renders with a link to / ${tag}`,
      { tag },
      async ({ page }) => {
        await page.goto(path)

        await expect(
          page.getByRole('heading', { level: 1, name: 'Page not found' }),
        ).toBeInViewport()
        await expect(page).toHaveTitle('Page not found - App')

        await page.getByRole('link', { name: 'Go to the home page' }).click()

        await expect(page).toHaveURL('/')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Starter page' }),
        ).toBeInViewport()
        await expect(page).toHaveTitle('App')
      },
    )
  }
}

test('the address /index.html opens the home page', async ({ page }) => {
  await page.goto('/index.html')

  await expect(
    page.getByRole('heading', { level: 1, name: 'Starter page' }),
  ).toBeVisible()
})

test('the Tab key and the Enter key follow the link of the not-found page', async ({
  page,
}) => {
  await page.goto('/no-such-page')
  await expect(
    page.getByRole('link', { name: 'Go to the home page' }),
  ).toBeVisible()

  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL('/')
})

test('a crawler indexes the home route and not the not-found page', async ({
  page,
}) => {
  const robots = page.locator('head meta[name="robots"]')

  await page.goto('/no-such-page')
  await expect(robots).toHaveAttribute('content', 'noindex')

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(robots).toHaveCount(0)
})
