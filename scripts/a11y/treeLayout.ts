import { openRoute } from './focus.ts'
import { waitForFrames } from './fuzz.ts'
import { groupProblemsOf } from './treeGroups.ts'
import {
  type OpenContext,
  type RouteLimits,
  type RouteReading,
} from './treeShared.ts'
import { targetProblemsOf } from './treeTargets.ts'
import { cutTextsOf, longLinesOf } from './treeText.ts'
import assert from 'node:assert'
import { type Page } from 'playwright'

const PERCENT = 100
const SHIFT_DECIMALS = 4

const shiftOf = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const observer = new PerformanceObserver(() => {})

    observer.observe({ buffered: true, type: 'layout-shift' })

    const entries = observer.takeRecords() as Array<
      PerformanceEntry & { value: number }
    >
    let sum = 0

    observer.disconnect()

    for (const { value } of entries) {
      sum += value
    }

    return sum
  })

const shiftProblemsOf = async (
  page: Page,
  path: string,
  shiftMax: number,
): Promise<string[]> => {
  const shift = await shiftOf(page)

  assert(shift >= 0)

  return shift > shiftMax
    ? [
        `the route ${path} has a layout shift of ${shift.toFixed(SHIFT_DECIMALS)}, and the maximum is ${shiftMax}. Rule SIZE-08.`,
      ]
    : []
}

// The style sheet of a browser extension also has the last word over the style of the route.
const setTextSpacing = (
  page: Page,
  spacing: RouteLimits['text_spacing'],
): Promise<void> => {
  const text = [
    `letter-spacing: ${spacing.letter_min}em !important`,
    `line-height: ${spacing.line_height_min} !important`,
    `word-spacing: ${spacing.word_min}em !important`,
  ].join('; ')
  const paragraph = `margin-bottom: ${spacing.paragraph_min}em !important`

  return page.evaluate((css) => {
    const sheet = new CSSStyleSheet()

    sheet.replaceSync(css)
    document.adoptedStyleSheets.push(sheet)
  }, `* { ${text} } p { ${paragraph} }`)
}

// A text that the route cuts before the change is a selection of the design, such as a carousel.
const cutProblems = (
  path: string,
  before: Map<string, string>,
  after: Map<string, string>,
  cause: string,
): string[] =>
  [...after]
    .filter(([key]) => !before.has(key))
    .map(([, text]) => `the route ${path} cuts the text "${text}" ${cause}`)

export const readFullSize = async (
  path: string,
  limits: RouteLimits,
  openContext: OpenContext,
): Promise<RouteReading> => {
  assert(limits.layout.cumulative_layout_shift_max >= 0)

  const context = await openContext({
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const focusPage = await openRoute(await context.newPage(), path)
  const { page } = focusPage
  const title = await page.title()

  // The browser reports a shift only after it draws the frame.
  await waitForFrames(page)

  // The shift comes first, because each step after it changes the page.
  const shiftProblems = await shiftProblemsOf(
    page,
    path,
    limits.layout.cumulative_layout_shift_max,
  )
  const groupProblems = await groupProblemsOf(page, path)
  const lines = await longLinesOf(page, limits.line_length)
  const targetProblems = await targetProblemsOf(
    focusPage,
    path,
    limits.target.min_css_px,
  )
  const before = await cutTextsOf(page)

  await setTextSpacing(page, limits.text_spacing)

  const after = await cutTextsOf(page)

  await context.close()

  return {
    problems: [
      ...shiftProblems,
      ...groupProblems,
      ...lines.map(
        ({ count, max, text }) =>
          `the text "${text}" of the route ${path} has a line of ${count} characters, and the maximum is ${max}. Rule SIZE-05.`,
      ),
      ...targetProblems,
      ...cutProblems(
        path,
        before,
        after,
        'with the text spacing of the user. Rule SIZE-04.',
      ),
    ],
    title,
  }
}

// The zoom of the browser divides the CSS pixels of the window, so the zoom is a smaller window.
export const reflowProblemsOf = async (
  path: string,
  { reflow, target }: RouteLimits,
  openContext: OpenContext,
): Promise<string[]> => {
  assert(reflow.zoom_percent > PERCENT)

  const { height_css_px: height, width_css_px: width } = reflow
  const scale = reflow.zoom_percent / PERCENT
  const context = await openContext({
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    viewport: { height: height * scale, width: width * scale },
  })
  const focusPage = await openRoute(await context.newPage(), path)
  const { page } = focusPage
  const before = await cutTextsOf(page)

  await page.setViewportSize({ height, width })
  await waitForFrames(page)

  const after = await cutTextsOf(page)
  const content = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    width: document.documentElement.scrollWidth,
  }))
  const targetProblems = await targetProblemsOf(
    focusPage,
    path,
    target.min_css_px,
  )

  await context.close()

  return [
    ...(content.width > width && content.height > height
      ? [
          `the route ${path} scrolls in two directions at ${width} by ${height} CSS pixels, because its content is ${content.width} pixels wide. Rule SIZE-02.`,
        ]
      : []),
    ...cutProblems(
      path,
      before,
      after,
      `at a zoom of ${reflow.zoom_percent} percent. Rule SIZE-03.`,
    ),
    ...targetProblems,
  ]
}
