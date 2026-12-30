import { readYaml } from './io.ts'
import assert from 'node:assert'

export const ROUTE_LIST_PATH = 'route-list.yaml'

const RECORDS_MAX = 1_000

// A routes file with only comments parses as null, and it holds no record.
export const readRecords = <R>(path: string): R[] => {
  assert(path.endsWith('.yaml'))

  const records = readYaml<null | R[]>(path) ?? []

  assert(Array.isArray(records))
  assert(records.length <= RECORDS_MAX)

  return records
}

// The one reader of the route list.
export const routePathsOf = (): string[] => {
  const paths = readRecords<{ path: string }>(ROUTE_LIST_PATH).map(
    (record) => record.path,
  )

  assert(paths.length > 0, `${ROUTE_LIST_PATH} holds no route`)
  assert(
    paths.every((path) => typeof path === 'string' && path.startsWith('/')),
    `each path of ${ROUTE_LIST_PATH} must start with /`,
  )
  assert(
    new Set(paths).size === paths.length,
    `${ROUTE_LIST_PATH} holds a path two times`,
  )

  return paths
}
