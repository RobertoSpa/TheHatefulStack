import { ROUTE_LIST_PATH } from './routes.ts'
import assert from 'node:assert'

export type RouteState = { path: string; state: State }

// One screen of a route that differs from the first paint. The header of e2e/states.yaml describes each field.
export type State = {
  answers?: Record<string, Json>
  clicks?: string[]
  name: string
  storage?: Record<string, string>
}
export type StatesRecord = { path: string; states: State[] }
type Json = boolean | Json[] | null | number | string | { [key: string]: Json }

export const STATES_PATH = 'e2e/states.yaml'

const STATES_MAX = 1_000
const STATE_KEYS = new Set(['answers', 'clicks', 'name', 'storage'])

const assertState = (path: string, state: State): void => {
  assert(typeof state.name === 'string', `a state of ${path} has no name`)

  const label = `the state ${state.name} of ${path}`

  for (const key of Object.keys(state)) {
    assert(STATE_KEYS.has(key), `${label} has the unknown key ${key}`)
  }

  assert(
    Array.isArray(state.clicks ?? []),
    `the clicks of ${label} are not a list`,
  )

  const parts = [state.answers, state.clicks, state.storage]

  assert(
    parts.some((part) => Object.keys(part ?? {}).length > 0),
    `${label} has no click, no storage, and no answer`,
  )
}

// A state of an unknown route gets no test, so it is refused and not skipped.
export const routeStatesOf = (
  records: StatesRecord[],
  routePaths: string[],
): RouteState[] => {
  const seen = new Set<string>()
  const found: RouteState[] = []

  for (const { path, states } of records) {
    assert(
      routePaths.includes(path),
      `${path} of ${STATES_PATH} is not a route of ${ROUTE_LIST_PATH}`,
    )
    assert(
      Array.isArray(states) && states.length > 0,
      `the record of ${path} has no state`,
    )

    for (const state of states) {
      assertState(path, state)

      const key = `${path} ${state.name}`

      assert(
        !seen.has(key),
        `the route ${path} has two states with the name ${state.name}`,
      )
      seen.add(key)
      found.push({ path, state })
    }
  }

  assert(found.length <= STATES_MAX)

  return found
}
