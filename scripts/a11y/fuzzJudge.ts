import { type PageState } from './focus.ts'
import {
  ESCAPE,
  isRequest,
  isTab,
  NO_KEY,
  refuse,
  refuseInvariant,
  type Run,
  type Step,
} from './fuzzShared.ts'

// Undefined when the user requested the change with the key.
const contextRuleOf = (
  key: string,
  before: PageState,
): undefined | { cause: string; rule: string } => {
  if (isTab(key)) {
    return { cause: 'when the focus moves', rule: 'FOC-04' }
  }

  if (isRequest(key, before)) {
    return undefined
  }

  if (key === ESCAPE || key === NO_KEY) {
    return { cause: 'with no request of the user', rule: 'CON-05' }
  }

  return { cause: 'when a value changes', rule: 'FOC-05' }
}

export const judgeContext = (run: Run, step: Step): void => {
  const { after, before, key } = step
  const broken = contextRuleOf(key, before)

  if (broken === undefined) {
    return
  }

  const changes = [...after.changes]

  if (after.path !== before.path) {
    changes.push(`opens the route ${after.path}`)
  }

  if (isTab(key) && after.values !== before.values) {
    changes.push('changes a value')
  }

  for (const change of changes) {
    refuse(run, `${change} ${broken.cause}`, broken.rule, step)
  }
}

export const judgeFocus = (run: Run, step: Step): void => {
  const { after, before, key } = step

  if (before.element === null || after.element !== null) {
    return
  }

  if (after.focused) {
    refuseInvariant(
      run,
      'focus_is_never_on_the_body',
      'moves the focus to the body',
      step,
    )
  } else if (!isTab(key)) {
    refuseInvariant(
      run,
      'focus_stays_in_the_document',
      'moves the focus out of the document with no Tab key',
      step,
    )
  }
}

export const judgeModal = (run: Run, step: Step): void => {
  const { after, before, key } = step

  for (const modal of after.modals) {
    if (!before.modals.includes(modal)) {
      run.openers.set(modal, before.element)
    }
  }

  if (key !== ESCAPE || before.modal === null) {
    return
  }

  if (after.modals.includes(before.modal)) {
    refuseInvariant(
      run,
      'escape_always_leaves_a_modal',
      'keeps a modal open after Escape',
      step,
    )

    return
  }

  const opener = run.openers.get(before.modal) ?? null

  if (opener !== null && opener !== after.element) {
    refuseInvariant(
      run,
      'escape_always_leaves_a_modal',
      'closes a modal and does not return the focus to the element that opened it',
      step,
    )
  }
}
