import { type FocusPage, openRoute, stopNameOf, walkFocus } from './focus.ts'
import { indicatorOf } from './indicator.ts'
import { type OpenContext, type RouteLimits } from './treeShared.ts'
import assert from 'node:assert'
import { type JSHandle, type Page } from 'playwright'

const PERCENT = 100

type CoverTest = (active: Element, element: Element) => boolean

// The canvas reads each syntax of a color, also the new color spaces.
const alphaReaderOf = (
  page: Page,
): Promise<JSHandle<(color: string) => number | undefined>> =>
  page.evaluateHandle(() => {
    const canvas = new OffscreenCanvas(1, 1).getContext('2d')

    if (canvas === null) {
      throw new Error('the browser gives no canvas')
    }

    return (color: string) => {
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = color
      canvas.fillRect(0, 0, 1, 1)

      return canvas.getImageData(0, 0, 1, 1).data[3]
    }
  })

// True when an element that is not a part of the active element paints on top of it.
const coverTestOf = async (page: Page): Promise<JSHandle<CoverTest>> => {
  const alphaReader = await alphaReaderOf(page)

  return alphaReader.evaluateHandle((alphaOf) => {
    const REPLACED = 'canvas, embed, iframe, img, input, object, svg, video'

    const isPainted = (element: Element) => {
      const style = getComputedStyle(element)
      const hasPaint =
        element.matches(REPLACED) ||
        style.backgroundImage !== 'none' ||
        alphaOf(style.backgroundColor) !== 0

      return hasPaint && element.checkVisibility({ opacityProperty: true })
    }

    return (active: Element, element: Element) => {
      const isRelated =
        element.contains(active) ||
        active.contains(element) ||
        element.closest('label')?.control === active

      return !isRelated && isPainted(element)
    }
  })
}

// The elements at each point of the active element, from the top to the bottom.
// shortcut: a grid of 20 by 20 points, and a text with no background hides nothing, compare pictures when a route needs more.
const stackReaderOf = (
  page: Page,
): Promise<JSHandle<(active: Element) => Element[][]>> =>
  page.evaluateHandle(() => (active: Element) => {
    const POINTS_PER_SIDE = 20
    const root = active.getRootNode() as Document | ShadowRoot
    const { height, left, top, width } = active.getBoundingClientRect()

    return Array.from({ length: POINTS_PER_SIDE ** 2 }, (_, index) => {
      const column = (index % POINTS_PER_SIDE) + 0.5
      const row = Math.floor(index / POINTS_PER_SIDE) + 0.5

      return root.elementsFromPoint(
        left + (width * column) / POINTS_PER_SIDE,
        top + (height * row) / POINTS_PER_SIDE,
      )
    })
  })

type FocusTests = {
  coverTest: JSHandle<CoverTest>
  stackReader: JSHandle<(active: Element) => Element[][]>
}

const obscuredPercentOf = async (
  { registry }: FocusPage,
  tests: FocusTests,
): Promise<number> => {
  const points = await registry.evaluate(
    (known, { coverTest: isCover, stackReader: stacksOf }) => {
      const active = known.activeOf()

      if (active === null) {
        return []
      }

      return stacksOf(active).map((stack) => {
        const depth = stack.findIndex((element) => active.contains(element))

        return {
          isHidden: stack
            .slice(0, Math.max(0, depth))
            .some((element) => isCover(active, element)),
          isInside: depth >= 0,
        }
      })
    },
    tests,
  )
  // A point outside a round corner or outside the window does not show the element.
  const inside = points.filter(({ isInside }) => isInside)
  const hidden = inside.filter(({ isHidden }) => isHidden)

  assert(hidden.length <= inside.length)

  return inside.length === 0 ? 0 : (hidden.length / inside.length) * PERCENT
}

// elementsFromPoint does not give an element that lets the pointer through, but that element can hide the focus.
const catchEachPointer = ({ page }: FocusPage): Promise<void> =>
  page.evaluate(() => {
    const sheet = new CSSStyleSheet()

    sheet.replaceSync('* { pointer-events: auto !important }')
    document.adoptedStyleSheets.push(sheet)
  })

export const focusProblemsOf = async (
  path: string,
  { focus }: RouteLimits,
  openContext: OpenContext,
): Promise<string[]> => {
  assert(focus.contrast_min > 1)
  assert(focus.obscured_percent_max < PERCENT)

  const context = await openContext({
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const lens = await context.newPage()
  const page = await context.newPage()

  await page.clock.install()

  const focusPage = await openRoute(page, path)
  const problems = new Set<string>()

  await catchEachPointer(focusPage)

  const tests = {
    coverTest: await coverTestOf(page),
    stackReader: await stackReaderOf(page),
  }

  const checkObscured = async () => {
    const percent = await obscuredPercentOf(focusPage, tests)

    if (percent > focus.obscured_percent_max) {
      problems.add(
        `the route ${path} hides ${Math.ceil(percent)} percent of ${await stopNameOf(page)} while it has focus, and the maximum is ${focus.obscured_percent_max}. Rule FOC-03.`,
      )
    }
  }

  const closed = await walkFocus(focusPage, 'Tab', async () => {
    const { areaPx, neededPx } = await indicatorOf(focusPage, lens, focus)

    if (areaPx < neededPx) {
      problems.add(
        `the route ${path} shows a focus indicator on ${await stopNameOf(page)} that is smaller than a perimeter of ${focus.perimeter_min_css_px} CSS pixels with a contrast of ${focus.contrast_min} to 1. Rule FOC-02.`,
      )
    }

    await checkObscured()
  })

  // A sticky header hides an element that the user gets to from below. A trap is a problem of rule KEY-02.
  if (closed) {
    await walkFocus(focusPage, 'Shift+Tab', checkObscured)
  }

  await context.close()

  return [...problems]
}
