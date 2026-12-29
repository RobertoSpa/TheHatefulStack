import { type FocusPage } from './focus.ts'
import assert from 'node:assert'
import { type JSHandle, type Page } from 'playwright'

type Point = { x: number; y: number }
type PressCounter = (element: Element, center: Point, axis: Point) => number
type PressTest = (element: Element, point: Point) => boolean
type Size = { height: number; width: number }

const ROLES = [
  'button',
  'checkbox',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'slider',
  'switch',
  'tab',
  'treeitem',
]
const TARGETS = [
  'a[href]',
  'button:enabled',
  'input:enabled:not([type="hidden"])',
  'select:enabled',
  'summary',
  'textarea:enabled',
  ...ROLES.map((role) => `[role="${role}"]:not(:disabled)`),
].join(', ')

// WCAG 2.2 SC 2.5.5 exempts a target in a sentence, because the line height gives its height.
const sentenceTestOf = (
  page: Page,
): Promise<JSHandle<(element: Element) => boolean>> =>
  page.evaluateHandle((targets) => {
    const blockOf = (start: Element | null) => {
      let block = start

      while (block !== null && getComputedStyle(block).display === 'inline') {
        block = block.parentElement
      }

      return block
    }

    const textsOf = (block: Element) => {
      const nodes = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
      const texts: Text[] = []

      while (nodes.nextNode()) {
        texts.push(nodes.currentNode as Text)
      }

      return texts
    }

    return (element: Element) => {
      const block = blockOf(element)

      return (
        block !== null &&
        block !== element &&
        textsOf(block).some(
          ({ data, parentElement }) =>
            /\p{L}/u.test(data) &&
            parentElement?.closest(targets) === null &&
            blockOf(parentElement) === block,
        )
      )
    }
  }, TARGETS)

// The hit test and not the box, because a label and a pseudo-element also take the press.
const pressTestOf = (page: Page): Promise<JSHandle<PressTest>> =>
  page.evaluateHandle(() => (element: Element, { x, y }: Point) => {
    const hit = document.elementFromPoint(x, y)
    const label = hit?.closest('label')

    return element.contains(hit) || label?.control === element
  })

// The count is 0 when the center does not take the press.
const pressCounterOf = async (
  page: Page,
  minPx: number,
): Promise<JSHandle<PressCounter>> => {
  const pressTest = await pressTestOf(page)

  return pressTest.evaluateHandle(
    (isPressed, min) => (element: Element, center: Point, axis: Point) => {
      const takesPress = (step: number) =>
        isPressed(element, {
          x: center.x + step * axis.x,
          y: center.y + step * axis.y,
        })

      // shortcut: a side longer than 10 minimums counts as 10, count more when a message must give the full width.
      const lastStep = 10 * min
      const countOn = (side: -1 | 1) => {
        let count = 0

        while (count < lastStep && takesPress(side * (count + 1))) {
          count += 1
        }

        return count
      }

      return takesPress(0) ? countOn(-1) + 1 + countOn(1) : 0
    },
    minPx,
  )
}

const pressSizeOf = async (
  page: Page,
  minPx: number,
): Promise<JSHandle<(element: Element, start: Element) => null | Size>> => {
  const pressCounter = await pressCounterOf(page, minPx)

  return pressCounter.evaluateHandle(
    (countOf) => (element: Element, start: Element) => {
      start.scrollIntoView({
        behavior: 'instant',
        block: 'center',
        inline: 'center',
      })

      // A link on two lines has two boxes, and the center of the two can be outside the link.
      const [box] = start.getClientRects()

      // A box of 1 px is for a screen reader only.
      if (box === undefined || Math.min(box.height, box.width) <= 1) {
        return null
      }

      // The hit test rounds a part of a pixel, and then 43 pixels count as 44.
      const center = {
        x: Math.floor(box.left + box.width / 2),
        y: Math.floor(box.top + box.height / 2),
      }
      const height = countOf(element, center, { x: 0, y: 1 })
      const width = countOf(element, center, { x: 1, y: 0 })

      return height === 0 ? null : { height, width }
    },
  )
}

export const targetProblemsOf = async (
  { page, registry }: FocusPage,
  path: string,
  minPx: number,
): Promise<string[]> => {
  assert(path.startsWith('/'))
  assert(minPx > 1)

  const isExempt = await sentenceTestOf(page)
  const sizeOf = await pressSizeOf(page, minPx)
  const targets = await registry.evaluate(
    (known, tests) => {
      const read = [...document.querySelectorAll(tests.targets)].map(
        (element) => ({
          isExempt: tests.isExempt(element),
          label: known.labelOf(element),
          sizes: [element, ...((element as HTMLInputElement).labels ?? [])]
            .map((start) => tests.sizeOf(element, start))
            .filter((size) => size !== null),
        }),
      )

      window.scrollTo({ behavior: 'instant', left: 0, top: 0 })

      return read
    },
    { isExempt, sizeOf, targets: TARGETS },
  )

  return targets
    .filter((target) => !target.isExempt)
    .flatMap(({ label, sizes }) => {
      const [first] = sizes
      const isLarge = sizes.some(
        ({ height, width }) => Math.min(height, width) >= minPx,
      )

      // With no size, the pointer does not get to the element at this time.
      return first === undefined || isLarge
        ? []
        : [
            `the target ${label} of the route ${path} is ${first.width} by ${first.height} CSS pixels, and the minimum is ${minPx} by ${minPx}. Rule SIZE-01.`,
          ]
    })
}
