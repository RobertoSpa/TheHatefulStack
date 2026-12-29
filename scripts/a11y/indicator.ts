import { type FocusPage } from './focus.ts'
import { type Policy } from './policyChecks.ts'
import { contrastRatio } from './tokensChecks.ts'
import assert from 'node:assert'
import { type ElementHandle, type JSHandle, type Page } from 'playwright'

type Box = { bottom: number; left: number; right: number; top: number }
type ColorChange = { contrast: number; pixelsCount: number }
// areaPx counts the pixels with the minimum contrast. neededPx is the area of the smallest perimeter.
type Indicator = { areaPx: number; neededPx: number }
type Size = { height: number; width: number }

const PAUSE_LEAD_MS = 1_000
const PAUSE_TRIES_MAX = 5
const PAST_ERROR = 'Cannot fast-forward to the past'
const PERCENT = 100

// The clock refuses a time in the past, and a busy page can use the full lead before the call, so each try has a longer lead.
const pauseClock = async (page: Page): Promise<void> => {
  let leadMs = PAUSE_LEAD_MS

  for (let count = 1; count <= PAUSE_TRIES_MAX; count += 1) {
    const now = await page.evaluate(() => Date.now())

    try {
      await page.clock.pauseAt(now + leadMs)

      return
    } catch (error) {
      assert(error instanceof Error)

      if (count === PAUSE_TRIES_MAX || !error.message.includes(PAST_ERROR)) {
        throw error
      }

      leadMs *= 2
    }
  }
}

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

// The two colors of the pixels that change with the focus and then change back, with their count. A clock does not change back.
const changedColorsOf = (
  lens: Page,
  pictures: [string, string, string],
): Promise<Array<[string, number]>> =>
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
    const counts = new Map<string, number>()

    // Each pixel is 4 bytes: red, green, blue, and alpha.
    for (let offset = 0; offset < first.byteLength; offset += 4) {
      const one = first.getUint32(offset)
      const two = second.getUint32(offset)

      if (one !== two && one === third.getUint32(offset)) {
        const pair = [one, two]
          .map((color) => `#${color.toString(16).padStart(8, '0').slice(0, 6)}`)
          .join(' ')

        counts.set(pair, (counts.get(pair) ?? 0) + 1)
      }
    }

    return [...counts]
  }, pictures)

// The length of the sides that the window shows, because the picture holds the window only.
const visibleLengthOf = (
  { bottom, left, right, top }: Box,
  { height: heightMax, width: widthMax }: Size,
): number => {
  const height = Math.min(bottom, heightMax) - Math.max(top, 0)
  const width = Math.min(right, widthMax) - Math.max(left, 0)
  // A side on the edge of the window has its ring outside the window.
  const sidesX = [left > 0, right < widthMax].filter(Boolean)
  const sidesY = [top > 0, bottom < heightMax].filter(Boolean)

  return (
    Math.max(0, height) * sidesX.length + Math.max(0, width) * sidesY.length
  )
}

const radiusOf = (value: string, side: number): number => {
  const amount = Number.parseFloat(value)
  const radius = value.includes('%') ? (side * amount) / PERCENT : amount

  assert(radius >= 0)

  return Math.min(radius, side / 2)
}

// The area of a perimeter in the element. A round corner is shorter than a square corner.
const perimeterAreaOf = async (
  active: JSHandle<HTMLElement>,
  thicknessPx: number,
): Promise<number> => {
  const { boxes, radius, size } = await active.evaluate((element) => ({
    boxes: [element.getBoundingClientRect(), ...element.getClientRects()].map(
      ({ bottom, left, right, top }) => ({ bottom, left, right, top }),
    ),
    radius: getComputedStyle(element).borderTopLeftRadius,
    size: { height: window.innerHeight, width: window.innerWidth },
  }))
  const [box, ...parts] = boxes

  assert(box !== undefined)

  let partsLength = 0

  for (const part of parts) {
    partsLength += visibleLengthOf(part, size)
  }

  const side = Math.min(box.bottom - box.top, box.right - box.left)
  // A link on two lines has two boxes, and the box around the two can be longer than the two.
  const length = Math.min(visibleLengthOf(box, size), partsLength)
  const roundLength = length - (8 - 2 * Math.PI) * radiusOf(radius, side)
  const cornersArea = 4 * thicknessPx ** 2

  // One pixel at least, because an element of 1 pixel must also show a change.
  return Math.max(1, roundLength * thicknessPx - cornersArea)
}

// The whole window, because the indicator can be on a label that is far from its control.
const readChanges = async (
  { page, registry }: FocusPage,
  lens: Page,
  thicknessPx: number,
): Promise<{ changes: ColorChange[]; neededPx: number }> => {
  assert(page !== lens)
  assert(thicknessPx >= 0)

  const active = await registry.evaluateHandle(
    (known) => known.activeOf() as HTMLElement,
  )

  // A route that draws by itself must not draw between two pictures.
  await pauseClock(page)

  const first = await pictureOf(page)

  await moveFocus(active, 'blur')

  const second = await pictureOf(page)
  const neededPx = await perimeterAreaOf(active, thicknessPx)

  await moveFocus(active, 'focus')

  const third = await pictureOf(page)

  await page.clock.resume()
  await active.dispose()

  const counts = await changedColorsOf(lens, [first, second, third])

  return {
    changes: counts.map(([pair, pixelsCount]) => {
      const [one = '', two = ''] = pair.split(' ')

      return { contrast: contrastRatio(one, two), pixelsCount }
    }),
    neededPx,
  }
}

export const indicatorContrastOf = async (
  focusPage: FocusPage,
  lens: Page,
): Promise<number> => {
  const { changes } = await readChanges(focusPage, lens, 0)
  let contrastMax = 1

  for (const { contrast } of changes) {
    contrastMax = Math.max(contrastMax, contrast)
  }

  assert(contrastMax >= 1)

  return contrastMax
}

// WCAG 2.2 SC 2.4.13: the area of the change is the area of a perimeter of the element with no focus.
export const indicatorOf = async (
  focusPage: FocusPage,
  lens: Page,
  limits: Policy['focus'],
): Promise<Indicator> => {
  assert(limits.contrast_min > 1)
  assert(limits.perimeter_min_css_px > 0)

  const { changes, neededPx } = await readChanges(
    focusPage,
    lens,
    limits.perimeter_min_css_px,
  )
  const areaPx = changes
    .filter(({ contrast }) => contrast >= limits.contrast_min)
    .reduce((sum, { pixelsCount }) => sum + pixelsCount, 0)

  return { areaPx, neededPx }
}
