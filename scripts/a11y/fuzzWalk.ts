import { type PageState, readState, stopNameOf, walkFocus } from './focus.ts'
import { judgeContext } from './fuzzJudge.ts'
import {
  BACKWARD,
  ESCAPE,
  FORWARD,
  NO_KEY,
  refuseInvariant,
  type Run,
} from './fuzzShared.ts'
import { goldenDifference } from './goldenChecks.ts'
import { indicatorContrastOf } from './indicator.ts'
import assert from 'node:assert'
import { stringify } from 'yaml'

const IDLE_MS = 1_000

// Each step of the walk is a move of the focus alone, so rule FOC-04 applies to it.
const reachesEnd = (run: Run, key: string): Promise<boolean> =>
  walkFocus(run.focusPage, key, (after, before) => {
    judgeContext(run, { after, before, key, number: 0 })

    return Promise.resolve()
  })

const checkExit = async (run: Run): Promise<void> => {
  const { page } = run.focusPage

  if (await reachesEnd(run, FORWARD)) {
    return
  }

  if (await reachesEnd(run, BACKWARD)) {
    return
  }

  await page.keyboard.press(ESCAPE)

  if (await reachesEnd(run, FORWARD)) {
    return
  }

  refuseInvariant(
    run,
    'no_state_has_no_exit',
    `keeps the focus on ${await stopNameOf(page)}. Tab, Shift+Tab, and Escape do not leave it`,
  )
}

const checkIndicator = async (
  run: Run,
  state: PageState,
  name: string,
): Promise<void> => {
  const { contrastMin } = run.settings
  const place = `${state.place} ${state.label}`

  if (run.placesWithIndicator.has(place)) {
    return
  }

  run.placesWithIndicator.add(place)

  const contrast = await indicatorContrastOf(run.focusPage, run.lens)

  if (contrast < contrastMin) {
    refuseInvariant(
      run,
      'focus_is_always_visible',
      `shows no focus indicator with a contrast of ${contrastMin} to 1 on ${name}`,
    )
  }
}

// Enter and Space can start a mode that keeps the focus, so each one gets its own exit check.
export const checkPlace = async (
  run: Run,
  state: PageState,
  key: string,
): Promise<void> => {
  assert(state.element !== null)

  await checkIndicator(run, state, await stopNameOf(run.focusPage.page))

  // The Escape invariant is the exit of a modal, because a modal keeps Tab in it. Rule FOC-06.
  if (state.modal !== null) {
    return
  }

  const mode = key === 'Enter' || key === 'Space' ? key : ''
  const place = `${state.place} ${state.label} ${mode}`

  if (!run.placesWithExit.has(place)) {
    run.placesWithExit.add(place)
    await checkExit(run)
  }
}

// The random keys do not get to the last elements of a long route, so this walk visits each one.
export const checkOrder = async (run: Run, golden: string): Promise<void> => {
  const names: string[] = []
  const closed = await walkFocus(
    run.focusPage,
    FORWARD,
    async (after, before) => {
      const name = await stopNameOf(run.focusPage.page)

      names.push(name)
      judgeContext(run, { after, before, key: FORWARD, number: 0 })
      await checkIndicator(run, after, name)
    },
  )

  if (!closed) {
    await checkExit(run)
  }

  const difference = goldenDifference(golden, stringify(names))

  if (difference !== undefined) {
    refuseInvariant(
      run,
      'tab_order_matches_the_golden_file',
      `has a different focus order: ${difference}`,
    )
  }
}

export const checkIdle = async (run: Run): Promise<void> => {
  const before = await readState(run.focusPage)

  await run.focusPage.page.waitForTimeout(IDLE_MS)

  const after = await readState(run.focusPage)

  judgeContext(run, { after, before, key: NO_KEY, number: 0 })
}
