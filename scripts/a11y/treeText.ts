import { type RouteLimits } from './treeShared.ts'
import assert from 'node:assert'
import { type JSHandle, type Page } from 'playwright'

// The four sides of a box, in CSS pixels of the window.
type Box = { bottom: number; left: number; right: number; top: number }
type Character = { center: number; height: number; text: string }
type Holder = Box & {
  display: string
  overflowX: string
  overflowY: string
  position: string
  transform: string
}
type LongLine = { count: number; max: number; text: string }
// The ancestors go from the inner box to the outer box.
type PageText = { ancestors: Holder[]; lines: Box[]; text: string }
type TextNodes = Array<{ node: Text; parent: Element }>

const TEXT_CHARS_MAX = 40
// The box of a line is higher than its letters, so a small cut hides no letter.
const CUT_SHARE_MAX = 0.25
const CJK =
  /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/gu

const textNodesOf = (page: Page): Promise<JSHandle<TextNodes>> =>
  page.evaluateHandle(() => {
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const found: TextNodes = []

    while (nodes.nextNode()) {
      const node = nodes.currentNode as Text
      const parent = node.parentElement
      const isVisible = parent?.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      })

      if (parent !== null && isVisible === true && node.data.trim() !== '') {
        found.push({ node, parent })
      }
    }

    return found
  })

const blockFinderOf = (
  page: Page,
): Promise<JSHandle<(start: Element) => Element>> =>
  page.evaluateHandle(() => (start: Element) => {
    let block = start

    while (
      block.parentElement !== null &&
      ['contents', 'inline'].includes(getComputedStyle(block).display)
    ) {
      block = block.parentElement
    }

    return block
  })

// The characters that each block draws. A space that the browser removes has no width.
const charactersOf = async (page: Page): Promise<Character[][]> => {
  const nodes = await textNodesOf(page)
  const blockFinder = await blockFinderOf(page)
  const blocks = await nodes.evaluate((found, blockOf) => {
    const byBlock = new Map<Element, Character[]>()
    const range = document.createRange()

    for (const { node, parent } of found) {
      const block = blockOf(parent)
      const characters = byBlock.get(block) ?? []
      let offset = 0

      byBlock.set(block, characters)

      for (const text of node.data) {
        range.setStart(node, offset)
        offset += text.length
        range.setEnd(node, offset)

        const { height, top, width } = range.getBoundingClientRect()

        if (width > 0) {
          characters.push({ center: top + height / 2, height, text })
        }
      }
    }

    // A box of 1 px holds a text for a screen reader only.
    return [...byBlock]
      .filter(([block]) => block.clientWidth !== 1)
      .map(([, characters]) => characters)
  }, blockFinder)

  await nodes.dispose()

  return blocks
}

const linesOf = (characters: Character[]): string[] => {
  const lines: Character[] = []

  for (const { center, height, text } of characters) {
    const last = lines.at(-1)

    // A superscript moves the center by less than half a line.
    if (
      last !== undefined &&
      Math.abs(center - last.center) < last.height / 2
    ) {
      last.text += text
    } else {
      lines.push({ center, height, text })
    }
  }

  assert(lines.length <= characters.length)

  return lines.map(({ text }) => text.trim())
}

// The longest line of each block that has a line longer than the maximum.
export const longLinesOf = async (
  page: Page,
  limits: RouteLimits['line_length'],
): Promise<LongLine[]> => {
  assert(limits.max_characters > 0)
  assert(limits.max_characters_cjk > 0)

  const blocks = await charactersOf(page)

  return blocks.flatMap((characters) => {
    const [longest] = linesOf(characters)
      .map((line) => {
        const all = [...line]
        const cjkCount = line.match(CJK)?.length ?? 0

        return {
          count: all.length,
          max:
            cjkCount > all.length / 2
              ? limits.max_characters_cjk
              : limits.max_characters,
          text: all.slice(0, TEXT_CHARS_MAX).join('').trim(),
        }
      })
      .filter(({ count, max }) => count > max)
      .toSorted((one, other) => other.count - one.count)

    return longest === undefined ? [] : [longest]
  })
}

const pageTextsOf = async (page: Page): Promise<PageText[]> => {
  const nodes = await textNodesOf(page)
  const texts = await nodes.evaluate((found) => {
    const range = document.createRange()

    const ancestorsOf = (start: Element) => {
      const elements: Element[] = []
      let element: Element | null = start

      while (element !== null) {
        elements.push(element)
        element = element.parentElement
      }

      return elements
    }

    const holderOf = (element: Element) => {
      const edge = element.getBoundingClientRect()
      const left = edge.left + element.clientLeft
      const top = edge.top + element.clientTop
      const { display, overflowX, overflowY, position, transform } =
        getComputedStyle(element)

      return {
        bottom: top + element.clientHeight,
        display,
        left,
        overflowX,
        overflowY,
        position,
        right: left + element.clientWidth,
        top,
        transform,
      }
    }

    return found.map(({ node, parent }) => {
      range.selectNodeContents(node)

      return {
        ancestors: ancestorsOf(parent).map(holderOf),
        lines: [...range.getClientRects()].map(
          ({ bottom, left, right, top }) => ({ bottom, left, right, top }),
        ),
        text: node.data.trim(),
      }
    })
  })

  await nodes.dispose()

  return texts
}

// An absolute box is not in the boxes between it and the box that gives its position.
const holdersOf = (ancestors: Holder[]): Holder[] => {
  const holders: Holder[] = []
  let isAbsolute = false

  for (const ancestor of ancestors) {
    const { display, position, transform } = ancestor

    if (!isAbsolute || position !== 'static' || transform !== 'none') {
      isAbsolute = position === 'absolute'

      if (display !== 'inline') {
        holders.push(ancestor)
      }
    }

    if (position === 'fixed') {
      break
    }
  }

  assert(holders.length <= ancestors.length)

  return holders
}

// The holders that cut on one axis. A holder outside a box that scrolls cuts nothing, because the user scrolls to the text.
const cuttersOf = (
  holders: Holder[],
  axis: 'overflowX' | 'overflowY',
): Holder[] => {
  const scroller = holders.findIndex((holder) =>
    ['auto', 'scroll'].includes(holder[axis]),
  )

  return (scroller === -1 ? holders : holders.slice(0, scroller)).filter(
    (holder) => ['clip', 'hidden'].includes(holder[axis]),
  )
}

// A box of 0 or 1 px hides its text on purpose.
const isClosed = ({ bottom, left, right, top }: Box): boolean =>
  Math.min(bottom - top, right - left) <= 1

const isCutX = (line: Box, { left, right }: Box): boolean =>
  Math.max(left - line.left, line.right - right) > 1

const isCutY = (line: Box, { bottom, top }: Box): boolean =>
  Math.max(top - line.top, line.bottom - bottom) >
  (line.bottom - line.top) * CUT_SHARE_MAX

const isCut = ({ ancestors, lines }: PageText): boolean => {
  const holders = holdersOf(ancestors)
  const cuttersX = cuttersOf(holders, 'overflowX')
  const cuttersY = cuttersOf(holders, 'overflowY')

  if ([...cuttersX, ...cuttersY].some(isClosed)) {
    return false
  }

  return lines.some(
    (line) =>
      cuttersX.some((holder) => isCutX(line, holder)) ||
      cuttersY.some((holder) => isCutY(line, holder)),
  )
}

// Each text that a box with a hidden overflow cuts. The key tells two places with the same text apart.
export const cutTextsOf = async (page: Page): Promise<Map<string, string>> => {
  assert(!page.isClosed())

  const texts = await pageTextsOf(page)
  const counts = new Map<string, number>()
  const cut = new Map<string, string>()

  for (const pageText of texts) {
    const { text } = pageText
    const count = (counts.get(text) ?? 0) + 1

    counts.set(text, count)

    if (isCut(pageText)) {
      cut.set(`${count} ${text}`, text.slice(0, TEXT_CHARS_MAX))
    }
  }

  assert(cut.size <= texts.length)

  return cut
}
