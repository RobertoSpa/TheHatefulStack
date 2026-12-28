import assert from 'node:assert'
import { type JSHandle, type Page } from 'playwright'
import { parse } from 'yaml'

export type FocusPage = { page: Page; registry: JSHandle<Registry> }

// focused is false after Tab goes past the last element, because the browser then takes the focus.
export type PageState = {
  changes: string[]
  element: null | number
  focused: boolean
  isValueControl: boolean
  label: string
  modal: null | number
  modals: number[]
  path: string
  place: string
  values: string
}

type FirstEntry = Array<Record<string, string> | string> | null
type Readers = {
  idOf: (element: Element) => number
  labelOf: (element: Element) => string
  placeOf: (element: Element) => string
  values: () => string
}
// The page holds this object, so each read of the state is one call.
type Registry = Readers & {
  activeOf: () => Element | null
  changes: string[]
  modal: string
  valueControl: string
}

export const STOPS_MAX = 1_000
// A date field and a frame have more than one Tab stop, and the page reads each one as the same element.
const REPEATS_MAX = 100

const NO_NAME = 'an element with no role and no name'

const readersOf = (page: Page): Promise<JSHandle<Readers>> =>
  page.evaluateHandle(() => {
    const LABEL_CHARS_MAX = 40
    const ids = new WeakMap<Element, number>()
    let idsCount = 0

    return {
      idOf: (element: Element) => {
        const id = ids.get(element) ?? idsCount

        if (id === idsCount) {
          ids.set(element, id)
          idsCount += 1
        }

        return id
      },
      labelOf: (element: Element) => {
        const name = element.ariaLabel ?? element.textContent

        return `${element.localName} "${name.trim().slice(0, LABEL_CHARS_MAX)}"`
      },
      placeOf: (element: Element) => {
        const root = element.getRootNode() as Document | ShadowRoot

        return String([...root.querySelectorAll('*')].indexOf(element))
      },
      values: () => {
        const texts = document.querySelectorAll<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >('input, select, textarea')
        const checked = document.querySelectorAll('input:checked')

        return JSON.stringify([
          [...texts].map((control) => control.value),
          [...texts].map((control) => [...checked].includes(control)),
        ])
      },
    }
  })

// Chrome starts each of these in the same task as its cause, so the step that made the change gets it.
const registryOf = async (page: Page): Promise<JSHandle<Registry>> => {
  assert(!page.isClosed())

  const readers = await readersOf(page)

  return readers.evaluateHandle((known) => {
    const SHADOW_ROOTS_MAX = 20
    const changes: string[] = []

    window.navigation.addEventListener('navigate', (event) => {
      if (!event.destination.sameDocument) {
        changes.push('opens a document')
      }
    })
    document.addEventListener(
      'submit',
      () => {
        changes.push('sends a form')
      },
      { capture: true },
    )
    window.open = () => {
      changes.push('opens a window')

      return null
    }

    return {
      ...known,
      activeOf: () => {
        let active = document.activeElement

        for (let depth = 0; depth < SHADOW_ROOTS_MAX; depth += 1) {
          active = active?.shadowRoot?.activeElement ?? active
        }

        return active === document.body ? null : active
      },
      changes,
      modal: 'dialog:modal, [aria-modal="true"]',
      valueControl:
        'input[type="checkbox"], input[type="radio"], select, option',
    }
  })
}

export const openRoute = async (
  page: Page,
  route: string,
): Promise<FocusPage> => {
  assert(route.startsWith('/'))

  await page.goto(route, { waitUntil: 'networkidle' })

  return { page, registry: await registryOf(page) }
}

export const readState = ({ registry }: FocusPage): Promise<PageState> =>
  registry.evaluate((known) => {
    const active = known.activeOf()
    const modal = active?.closest(known.modal) ?? null

    return {
      changes: known.changes.splice(0),
      element: active === null ? null : known.idOf(active),
      focused: document.hasFocus(),
      isValueControl: active?.matches(known.valueControl) ?? false,
      label: active === null ? 'the body' : known.labelOf(active),
      modal: modal === null ? null : known.idOf(modal),
      modals: [...document.querySelectorAll(known.modal)]
        .filter((element) =>
          element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }),
        )
        .map((element) => known.idOf(element)),
      path: window.location.pathname,
      place: active === null ? '' : known.placeOf(active),
      values: known.values(),
    }
  })

// The role and the name of the element that has the focus, in the notation of the aria golden file.
export const stopNameOf = async (page: Page): Promise<string> => {
  const focus = page.locator(':focus')

  if ((await focus.count()) === 0) {
    return NO_NAME
  }

  // The host of a shadow root can also match, and the element in it comes after the host.
  const entries = parse(await focus.last().ariaSnapshot(), {
    schema: 'failsafe',
  }) as FirstEntry
  const first = entries?.[0]

  if (first === undefined) {
    return NO_NAME
  }

  const [key, value] =
    typeof first === 'string'
      ? [first, '']
      : (Object.entries(first)[0] ?? ['', ''])

  assert(key.length > 0)

  // The attributes and the value of a control come after its name, and the two are its state.
  const nameEnd = key.lastIndexOf('"') + 1
  const role = key.split(' [')[0] ?? key

  if (nameEnd > 0) {
    return key.slice(0, nameEnd)
  }

  return key === 'text' ? `${key}: ${value}` : role
}

// True when the focus leaves the document. False when it comes back to an element, which is a trap.
export const walkFocus = async (
  focusPage: FocusPage,
  key: string,
  visit: (after: PageState, before: PageState) => Promise<void>,
): Promise<boolean> => {
  let before = await readState(focusPage)
  const seen = new Set([before.element])
  let repeatsCount = 0

  while (seen.size < STOPS_MAX && repeatsCount < REPEATS_MAX) {
    await focusPage.page.keyboard.press(key)

    const after = await readState(focusPage)

    if (after.element === null) {
      return true
    }

    if (after.element === before.element) {
      repeatsCount += 1
    } else if (seen.has(after.element)) {
      return false
    } else {
      repeatsCount = 0
      seen.add(after.element)
      await visit(after, before)
      before = after
    }
  }

  return false
}
