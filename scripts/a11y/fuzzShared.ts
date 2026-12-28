import { type FocusPage, type PageState } from './focus.ts'
import assert from 'node:assert'
import { type Page } from 'playwright'

export type FuzzSettings = {
  contrastMin: number
  invariants: string[]
  keys: string[]
  seed: number
  stepsCount: number
}

// isOpening is true only while the run opens the route, so no key opens a different document.
export type Guard = { isOpening: boolean; pendingCount: number }
export type Run = {
  focusPage: FocusPage
  guard: Guard
  lens: Page
  openers: Map<number, null | number>
  placesWithExit: Set<string>
  placesWithIndicator: Set<string>
  problems: Map<string, string>
  route: string
  settings: FuzzSettings
}
// number is 0 for a step that is not one of the random keys.
export type Step = {
  after: PageState
  before: PageState
  key: string
  number: number
}
type Invariant = keyof typeof INVARIANT_RULES

export const INVARIANT_RULES = {
  escape_always_leaves_a_modal: 'KEY-05',
  focus_is_always_visible: 'FOC-02',
  focus_is_never_on_the_body: 'KEY-01',
  focus_stays_in_the_document: 'KEY-01',
  no_state_has_no_exit: 'KEY-02',
  tab_order_matches_the_golden_file: 'FOC-01',
} as const

export const FORWARD = 'Tab'
export const BACKWARD = 'Shift+Tab'
export const ESCAPE = 'Escape'
export const NO_KEY = 'none'

export const isTab = (key: string): boolean =>
  key === FORWARD || key === BACKWARD

const stepTextOf = (step: Step | undefined): string => {
  if (step === undefined || step.key === NO_KEY) {
    return ''
  }

  const { after, before, key, number } = step

  // Tab does its damage on the element that gets the focus, and each other key on the element that has it.
  const label = isTab(key) ? after.label : before.label

  return number === 0
    ? ` The key ${key} on ${label}.`
    : ` Step ${number}, the key ${key} on ${label}.`
}

// Each symptom gives one line, with the first step that shows it.
export const refuse = (
  run: Run,
  symptom: string,
  rule: string,
  step?: Step,
): void => {
  assert(symptom.length > 0)
  assert(!symptom.endsWith('.'))

  if (run.problems.has(symptom)) {
    return
  }

  run.problems.set(
    symptom,
    `the route ${run.route} ${symptom}.${stepTextOf(step)} Rule ${rule}.`,
  )
}

export const refuseInvariant = (
  run: Run,
  invariant: Invariant,
  symptom: string,
  step?: Step,
): void => {
  if (run.settings.invariants.includes(invariant)) {
    refuse(run, symptom, INVARIANT_RULES[invariant], step)
  }
}

export const isRequest = (key: string, before: PageState): boolean => {
  if (key === 'Enter') {
    return true
  }

  if (key === 'Space') {
    return !before.isValueControl
  }

  return key === ESCAPE && before.modal !== null
}
