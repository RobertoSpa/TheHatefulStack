import { HomePage } from './homePage.tsx'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'

it('says that it is a placeholder and names the file to edit', async () => {
  const host = document.createElement('div')

  document.body.append(host)
  createRoot(host).render(
    <HomePage
      report={(error) => {
        throw new Error(`the page reported ${error.code}`)
      }}
    />,
  )

  await expect
    .poll(() => host.textContent)
    .toBe(
      'Starter pageThis page is a placeholder. Replace it with the first page of your project.Edit src/pages/home/ui/homePage.tsx',
    )
})
