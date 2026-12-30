import { expect, test } from '@playwright/test'

for (const tag of ['@desktop', '@phone']) {
  test(
    `when the home route opens, the main element holds a level 1 heading ${tag}`,
    { tag },
    async ({ page }) => {
      await page.goto('/')

      const main = page.getByRole('main')

      await expect(
        main.getByRole('heading', { level: 1, name: 'Starter page' }),
      ).toBeInViewport()
      await expect(main).toContainText('This page is a placeholder.')
    },
  )
}
