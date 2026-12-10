import { expect, it } from 'vitest'
import { page } from 'vitest/browser'

it('gives up a click on a missing button after 1 second', async () => {
  document.body.innerHTML = '<button type="button">Save</button>'

  await expect(
    page.getByRole('button', { name: 'Delete' }).click(),
  ).rejects.toThrow('Timeout 1000ms exceeded')
}, 3_000)
