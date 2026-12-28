import { type FocusPage } from './focus.ts'
import { contrastRatio } from './tokensChecks.ts'
import assert from 'node:assert'
import { type ElementHandle, type Page } from 'playwright'

// The clock refuses a time in the past, and the call itself takes time on a slow machine.
const PAUSE_LEAD_MS = 1_000

const pictureOf = async (page: Page): Promise<string> => {
  assert(!page.isClosed())

  const picture = await page.screenshot({
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
    type: 'png',
  })

  assert(picture.length > 0)

  return picture.toString('base64')
}

// No listener of the page sees the two moves, so a menu that closes on blur stays open.
const moveFocus = (
  element: ElementHandle<HTMLElement>,
  method: 'blur' | 'focus',
): Promise<void> =>
  element.evaluate((target, name) => {
    const types = ['blur', 'focus', 'focusin', 'focusout']
    const stop = (event: Event) => {
      event.stopImmediatePropagation()
    }

    for (const type of types) {
      window.addEventListener(type, stop, { capture: true })
    }

    if (name === 'blur') {
      target.blur()
    } else {
      target.focus({ preventScroll: true })
    }

    for (const type of types) {
      window.removeEventListener(type, stop, { capture: true })
    }
  }, method)

// The two colors of each pixel that changes with the focus and then changes back. A clock does not change back.
const changedColorsOf = (
  lens: Page,
  pictures: [string, string, string],
): Promise<string[]> =>
  lens.evaluate(async (all) => {
    const colorsOf = async (picture: string) => {
      const response = await fetch(`data:image/png;base64,${picture}`)
      const bitmap = await createImageBitmap(await response.blob())
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')

      if (context === null) {
        throw new Error('the browser gives no canvas')
      }

      context.drawImage(bitmap, 0, 0)

      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)

      return new DataView(data.buffer)
    }

    const first = await colorsOf(all[0])
    const second = await colorsOf(all[1])
    const third = await colorsOf(all[2])
    const pairs = new Set<string>()

    // Each pixel is 4 bytes: red, green, blue, and alpha.
    for (let offset = 0; offset < first.byteLength; offset += 4) {
      const one = first.getUint32(offset)
      const two = second.getUint32(offset)

      if (one !== two && one === third.getUint32(offset)) {
        pairs.add(
          [one, two]
            .map(
              (color) => `#${color.toString(16).padStart(8, '0').slice(0, 6)}`,
            )
            .join(' '),
        )
      }
    }

    return [...pairs]
  }, pictures)

// The whole window, because the indicator can be on a label that is far from its control.
export const indicatorContrastOf = async (
  { page, registry }: FocusPage,
  lens: Page,
): Promise<number> => {
  assert(page !== lens)

  const active = await registry.evaluateHandle(
    (known) => known.activeOf() as HTMLElement,
  )

  // A route that draws by itself must not draw between two pictures.
  await page.clock.pauseAt(
    (await page.evaluate(() => Date.now())) + PAUSE_LEAD_MS,
  )

  const first = await pictureOf(page)

  await moveFocus(active, 'blur')

  const second = await pictureOf(page)

  await moveFocus(active, 'focus')

  const third = await pictureOf(page)

  await page.clock.resume()
  await active.dispose()

  const pairs = await changedColorsOf(lens, [first, second, third])
  let contrastMax = 1

  for (const pair of pairs) {
    const [one = '', two = ''] = pair.split(' ')

    contrastMax = Math.max(contrastMax, contrastRatio(one, two))
  }

  assert(contrastMax >= 1)

  return contrastMax
}
