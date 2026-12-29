import {
  type FocusPage,
  openRoute,
  type PageState,
  readState,
} from './focus.ts'
import { judgeContext, judgeFocus, judgeModal } from './fuzzJudge.ts'
import {
  ESCAPE,
  type FuzzSettings,
  type Guard,
  INVARIANT_RULES,
  isRequest,
  type Run,
} from './fuzzShared.ts'
import { checkIdle, checkOrder, checkPlace } from './fuzzWalk.ts'
import assert from 'node:assert'
import { type BrowserContext, type Page } from 'playwright'

const STEPS_MAX = 100_000
const PENDING_TRIES_MAX = 100
const PENDING_DELAY_MS = 10
const LAYERS_MAX = 5
// The generator of Park and Miller. Each product stays below Number.MAX_SAFE_INTEGER.
const GENERATOR_FACTOR = 48_271
const GENERATOR_MODULUS = 2_147_483_647

const keySequenceOf = ({ keys, seed, stepsCount }: FuzzSettings): string[] => {
  assert(keys.length > 0)
  assert(stepsCount <= STEPS_MAX)
  assert(seed > 0)
  assert(seed < GENERATOR_MODULUS)

  const sequence: string[] = []
  let value = seed

  while (sequence.length < stepsCount) {
    value = (value * GENERATOR_FACTOR) % GENERATOR_MODULUS

    const key = keys[Math.floor((value / GENERATOR_MODULUS) * keys.length)]

    assert(key !== undefined)
    sequence.push(key)
  }

  return sequence
}

// Two frames let the page render. A change that waits for the end of an animation then has its end.
export const waitForFrames = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const WAIT_MS_MAX = 500
    const frames = () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      })

    await frames()

    const finite = document
      .getAnimations()
      .filter((animation) =>
        Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)),
      )

    if (finite.length > 0) {
      await Promise.race([
        Promise.allSettled(finite.map((animation) => animation.finished)),
        new Promise((resolve) => {
          setTimeout(resolve, WAIT_MS_MAX)
        }),
      ])
      await frames()
    }
  })

// The answer of the server can open a route, and that route belongs to the key that sent the request.
const waitForAnswers = async (run: Run): Promise<void> => {
  const { page } = run.focusPage

  for (let tries = 0; tries < PENDING_TRIES_MAX; tries += 1) {
    if (run.guard.pendingCount <= 0) {
      break
    }

    await page.waitForTimeout(PENDING_DELAY_MS)
  }

  await waitForFrames(page)
}

const resume = (run: Run, focusPage: FocusPage): void => {
  run.focusPage = focusPage
  run.guard.isOpening = false
}

const reopen = async (run: Run): Promise<void> => {
  run.openers.clear()
  run.guard.isOpening = true
  resume(run, await openRoute(run.focusPage.page, run.route))
}

// A list in a modal closes before the modal, so each layer gets its own Escape.
const closeLayers = async (run: Run, modal: number): Promise<void> => {
  const { page } = run.focusPage

  for (let count = 1; count < LAYERS_MAX; count += 1) {
    const { modals } = await readState(run.focusPage)

    if (!modals.includes(modal)) {
      break
    }

    await page.keyboard.press(ESCAPE)
    await waitForFrames(page)
  }
}

const stateAfter = async (
  run: Run,
  key: string,
  before: PageState,
): Promise<PageState> => {
  const { page } = run.focusPage

  await page.keyboard.press(key)
  await waitForFrames(page)

  if (isRequest(key, before)) {
    await waitForAnswers(run)
  }

  if (key === ESCAPE && before.modal !== null) {
    await closeLayers(run, before.modal)
  }

  return readState(run.focusPage)
}

const pressKey = async (
  run: Run,
  key: string,
  number: number,
): Promise<void> => {
  const before = await readState(run.focusPage)
  const after = await stateAfter(run, key, before)
  const step = { after, before, key, number }

  judgeContext(run, step)

  if (after.path !== before.path) {
    await reopen(run)

    return
  }

  judgeFocus(run, step)
  judgeModal(run, step)

  if (after.element !== null) {
    await checkPlace(run, after, key)

    const { path } = await readState(run.focusPage)

    if (path !== before.path) {
      await reopen(run)
    }
  }
}

// shortcut: a message of a WebSocket still goes out, stop it when a route writes through one.
const guardServer = async (
  context: BrowserContext,
  page: Page,
  guard: Guard,
): Promise<void> => {
  page.on('request', () => {
    guard.pendingCount += 1
  })
  page.on('requestfinished', () => {
    guard.pendingCount -= 1
  })
  page.on('requestfailed', () => {
    guard.pendingCount -= 1
  })
  context.on('page', async (opened) => {
    await opened.close()
  })
  // The context and not the page, because a window that the route opens also sends requests.
  await context.route('**', async (route) => {
    const request = route.request()
    const isForeign = request.isNavigationRequest() && !guard.isOpening

    if (request.method() === 'GET' && !isForeign) {
      await route.fallback()
    } else {
      await route.abort('aborted')
    }
  })
}

export const fuzzRoute = async (
  context: BrowserContext,
  route: string,
  golden: string,
  settings: FuzzSettings,
): Promise<string[]> => {
  assert(route.startsWith('/'))
  assert(settings.contrastMin > 1)

  for (const invariant of settings.invariants) {
    assert(
      Object.hasOwn(INVARIANT_RULES, invariant),
      `no check of the fuzz run has the name ${invariant}`,
    )
  }

  const lens = await context.newPage()
  const page = await context.newPage()
  const guard = { isOpening: true, pendingCount: 0 }

  await page.clock.install()
  await guardServer(context, page, guard)

  const run: Run = {
    focusPage: await openRoute(page, route),
    guard,
    lens,
    openers: new Map(),
    placesWithExit: new Set(),
    placesWithIndicator: new Set(),
    problems: new Map(),
    route,
    settings,
  }

  guard.isOpening = false
  await checkIdle(run)
  await reopen(run)
  await checkOrder(run, golden)
  await reopen(run)

  for (const [index, key] of keySequenceOf(settings).entries()) {
    await pressKey(run, key, index + 1)
  }

  await page.close()
  await lens.close()

  return [...run.problems.values()]
}
