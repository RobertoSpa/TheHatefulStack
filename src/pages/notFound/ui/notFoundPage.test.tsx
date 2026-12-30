import { NotFoundPage } from './notFoundPage.tsx'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'

it('says that no page has the address, and gives the way to the home page', async () => {
  const host = document.createElement('div')

  document.body.append(host)
  createRoot(host).render(
    <NotFoundPage
      report={(error) => {
        throw new Error(`the page reported ${error.code}`)
      }}
    />,
  )

  await expect
    .poll(() => host.textContent)
    .toBe('Page not foundNo page has this address.Go to the home page')
})
