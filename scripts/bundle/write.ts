import { type Outcome } from '../gates.ts'
import { readText } from '../io.ts'
import { POLICY_PATHS } from '../policies.ts'
import {
  type Budget,
  KINDS,
  type Policy,
  type Route,
  type Sizes,
} from './shared.ts'
import { measure } from './size.ts'
import assert from 'node:assert'
import { writeFileSync } from 'node:fs'
import { type Document, isMap, parseDocument, Scalar } from 'yaml'

type Kind = (typeof KINDS)[number]

const SOURCE = ' The build size plus stage.slack_bytes, from pnpm bundle:write.'

const loweredOf = (
  budget: Budget,
  used: Budget,
  slackBytes: number,
): Array<[Kind, number]> => {
  assert(slackBytes >= 0)
  assert(used.total >= 0)

  return KINDS.map((kind): [Kind, number] => [
    kind,
    Math.min(budget[kind], used[kind] + slackBytes),
  ]).filter(([kind, lowered]) => lowered < budget[kind])
}

const isLocked = (route: Route, stage: Policy['stage']): boolean => {
  assert(stage.order.length > 0)
  assert(stage.order.includes(stage.lock_from))

  // A stage that is not in stage.order has the index -1, and pnpm bundle:policy refuses it.
  return (
    stage.order.indexOf(route.stage) >= stage.order.indexOf(stage.lock_from)
  )
}

// The routes that BUD-03 locks. A record with no page ships nothing, so it stays open.
const lockedRoutesOf = ({ routes, stage }: Policy): Route[] => {
  assert(routes.length > 0)

  const locked = routes.filter((route) => isLocked(route, stage))

  assert(locked.length <= routes.length)

  return locked.length > 0
    ? locked
    : routes.filter((route) => route.page !== undefined).slice(0, 1)
}

// The new number gets a new comment, because the old comment names the source of the old number.
const writeBudget = (
  document: Document,
  index: number,
  kind: Kind,
  bytes: number,
): void => {
  const budget = document.getIn(['routes', index, 'budget'])

  assert(isMap(budget))
  assert(Number.isInteger(bytes))

  const place = budget.items.findIndex((pair) => String(pair.key) === kind)

  assert(place !== -1)

  if (place === 0) {
    // YAML keeps the comment of the first key on the map.
    budget.commentBefore = null
  }

  const key = new Scalar(kind)

  key.commentBefore = SOURCE
  budget.items[place] = document.createPair(key, bytes)
}

const lowerBudgets = (policy: Policy, sizes: Sizes): string[] => {
  assert(policy.routes.length > 0)
  assert(policy.stage.order.includes(policy.stage.lock_from))

  const document = parseDocument(readText(POLICY_PATHS.bundle))
  const locked = lockedRoutesOf(policy)
  const notes: string[] = []

  for (const [index, route] of policy.routes.entries()) {
    const used = sizes.routes[route.path]

    assert(used !== undefined, `the build gives no size for ${route.path}`)

    if (!locked.includes(route)) {
      continue
    }

    if (!isLocked(route, policy.stage)) {
      document.setIn(['routes', index, 'stage'], policy.stage.lock_from)
      notes.push(
        `${route.path} goes from the stage ${route.stage} to ${policy.stage.lock_from}`,
      )
    }

    for (const [kind, lowered] of loweredOf(
      route.budget,
      used,
      policy.stage.slack_bytes,
    )) {
      writeBudget(document, index, kind, lowered)
      notes.push(
        `${route.path} ${kind} budget goes from ${route.budget[kind]} to ${lowered}`,
      )
    }
  }

  if (notes.length > 0) {
    // No padding inside [ ], so the file stays in the format of Prettier.
    writeFileSync(
      POLICY_PATHS.bundle,
      document.toString({ flowCollectionPadding: false }),
    )
  } else {
    assert(document.errors.length === 0)
  }

  return notes
}

// Rules BUD-03 and STG-03. The one writer of a smaller budget and of the first lock.
export const writeSizes = async (policy: Policy): Promise<Outcome> => {
  assert(policy.routes.length > 0)

  const measured = measure(policy, process.cwd())

  if (measured.problems.length > 0) {
    return { notes: ['no file written'], problems: measured.problems }
  }

  assert(measured.sizes.total.wire > 0)

  const lowered = lowerBudgets(policy, measured.sizes)

  return {
    notes: lowered.length > 0 ? lowered : ['no budget gets smaller'],
    problems: [],
  }
}
