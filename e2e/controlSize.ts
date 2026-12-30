import { type JSHandle, type Locator, type Page } from '@playwright/test'
import assert from 'node:assert'

type TextBox = { box: HTMLElement; text: DOMRect }
type Widths = { actualPx: number; neededPx: number }

const CONTROLS_MAX = 1_000
const QUIET_MS = 500
const QUIET_MS_MAX = 10_000
// The value of these inputs is not a text that a narrow box can cut.
const TEXTLESS_TYPES = ['checkbox', 'color', 'file', 'image', 'radio', 'range']
const CONTROLS = `select, button, input${TEXTLESS_TYPES.map((type) => `:not([type="${type}"])`).join('')}`

// The scrollWidth of these controls does not show a cut value, but their max-content width holds the full value.
const WHOLE_VALUE_CONTROLS = [
  'select',
  ...['date', 'datetime-local', 'month', 'time', 'week'].map(
    (type) => `input[type="${type}"]`,
  ),
].join(', ')

// The widest entry sets the max-content width of a select, also when a different entry is on.
const maxContentWidthsOf = async (control: Locator): Promise<Widths> =>
  control.evaluate((element: HTMLInputElement | HTMLSelectElement) => {
    const widthPxOf = () => Number.parseFloat(getComputedStyle(element).width)
    const style = element.getAttribute('style')
    const actualPx = widthPxOf()

    for (const [property, value] of [
      ['transition', 'none'],
      ['flex', 'none'],
      ['min-width', '0'],
      ['max-width', 'none'],
      ['width', 'max-content'],
    ] as const) {
      element.style.setProperty(property, value, 'important')
    }

    const neededPx = widthPxOf()

    if (style === null) {
      element.removeAttribute('style')
    } else {
      element.setAttribute('style', style)
    }

    return { actualPx, neededPx }
  })

const scrollWidthsOf = async (input: Locator): Promise<Widths> =>
  input.evaluate(({ clientWidth, scrollWidth }) => ({
    actualPx: clientWidth,
    neededPx: scrollWidth,
  }))

// Each drawn text of a button, with the box that holds it.
const drawnTextsOf = async (button: Locator): Promise<JSHandle<TextBox[]>> =>
  button.evaluateHandle((element) => {
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const found: TextBox[] = []

    while (nodes.nextNode()) {
      const range = document.createRange()
      const box = nodes.currentNode.parentElement

      range.selectNodeContents(nodes.currentNode)

      const text = range.getBoundingClientRect()

      if (box !== null && text.width > 0) {
        found.push({ box, text })
      }
    }

    return found
  })

// Each drawn text of a button, with each box around it. A badge on the corner stops at its own box.
const textBoxesOf = async (button: Locator): Promise<JSHandle<TextBox[]>> =>
  button.evaluateHandle(
    (element, drawnTexts) => {
      const found: TextBox[] = []

      for (const { box: ownBox, text } of drawnTexts) {
        let box: HTMLElement | null = ownBox

        // A box of 1 px holds a text for a screen reader only.
        while (box !== null && element.contains(box) && box.clientWidth !== 1) {
          const isBadge: boolean = getComputedStyle(box).position === 'absolute'

          found.push({ box, text })
          box = isBadge ? null : box.parentElement
        }
      }

      return found
    },
    await drawnTextsOf(button),
  )

// The scrollWidth of a button misses a text that is cut on the left, and it counts a badge on the corner.
const textWidthsOf = async (button: Locator): Promise<Widths> => {
  const textBoxes = await textBoxesOf(button)

  return textBoxes.evaluate((found) => {
    const widths = found
      // An inline box has a clientWidth of 0, and its overflow value has no effect.
      .filter(
        ({ box }) =>
          box.matches('button') ||
          (box.clientWidth > 0 &&
            getComputedStyle(box).overflowX !== 'visible'),
      )
      .map(({ box, text }) => {
        const edge = box.getBoundingClientRect()
        const borderRightPx = box.offsetWidth - box.clientWidth - box.clientLeft
        const cutLeftPx = edge.left + box.clientLeft - text.left
        const cutRightPx = text.right - edge.right + borderRightPx
        const cutPx = Math.max(0, cutLeftPx) + Math.max(0, cutRightPx)

        return {
          actualPx: box.clientWidth,
          neededPx: box.clientWidth + cutPx,
        }
      })
      .toSorted(
        (one, other) =>
          other.neededPx - other.actualPx - (one.neededPx - one.actualPx),
      )

    return widths[0] ?? { actualPx: 0, neededPx: 0 }
  })
}

const widthsOf = async (control: Locator): Promise<Widths> => {
  const { isButton, isWholeValue } = await control.evaluate(
    (element, wholeValueControls) => ({
      isButton: element.matches('button'),
      isWholeValue: element.matches(wholeValueControls),
    }),
    WHOLE_VALUE_CONTROLS,
  )

  assert(!(isButton && isWholeValue))

  if (isWholeValue) {
    return maxContentWidthsOf(control)
  }

  return isButton ? textWidthsOf(control) : scrollWidthsOf(control)
}

// A screen can draw a control some time after its answer arrives.
const waitForQuietPage = async (page: Page): Promise<void> => {
  await page.waitForLoadState('networkidle')
  await page.evaluate(
    async ({ quietMs, quietMsMax }) => {
      await new Promise<void>((resolve, reject) => {
        const limit = setTimeout(() => {
          reject(new Error(`the page changes for more than ${quietMsMax} ms`))
        }, quietMsMax)
        const finish = () => {
          clearTimeout(limit)
          resolve()
        }

        let quiet = setTimeout(finish, quietMs)
        const observer = new MutationObserver(() => {
          clearTimeout(quiet)
          quiet = setTimeout(finish, quietMs)
        })

        observer.observe(document, {
          attributes: true,
          characterData: true,
          childList: true,
          subtree: true,
        })
      })
      await document.fonts.ready
    },
    { quietMs: QUIET_MS, quietMsMax: QUIET_MS_MAX },
  )
}

const nameOf = async (control: Locator): Promise<string> => {
  const [line] = (await control.ariaSnapshot()).split('\n')

  assert(line !== undefined)

  return line === ''
    ? control.evaluate((element) => element.outerHTML)
    : line.replace(/^- /u, '')
}

// One line for each visible control that is narrower than its value.
export const narrowControlsOf = async (page: Page): Promise<string[]> => {
  await waitForQuietPage(page)

  const controls = await page.locator(CONTROLS).filter({ visible: true }).all()
  const narrow: string[] = []

  assert(controls.length <= CONTROLS_MAX)

  for (const control of controls) {
    const { actualPx, neededPx } = await widthsOf(control)

    assert(actualPx >= 0)
    assert(neededPx >= 0)

    // A control of 1 px is for a screen reader only. A part of a pixel is a rounding error.
    if (actualPx > 1 && neededPx - actualPx >= 1) {
      narrow.push(
        `${await nameOf(control)} is ${Math.round(actualPx)} px wide, and its value needs ${Math.round(neededPx)} px`,
      )
    }
  }

  return narrow
}
