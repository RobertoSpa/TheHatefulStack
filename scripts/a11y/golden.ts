import { exists } from '../io.ts'
import { bundlePathsOf, readRecords } from '../routes.ts'
import { type RouteRecord } from './attestChecks.ts'
import { goldenFileOf } from './goldenChecks.ts'
import assert from 'node:assert'

export const recordPathsOf = (file: string): string[] => {
  const paths = readRecords<RouteRecord>(file)
    .map((record) => record.path ?? '')
    .filter((path) => path.length > 0)

  assert(paths.every((path) => path.startsWith('/')))

  return paths
}

// A route with no record has no golden file, but each rule of the browser run applies to it.
export const treePathsOf = (file: string): string[] => {
  const paths = new Set([...bundlePathsOf(), ...recordPathsOf(file)])

  assert(paths.size > 0)

  return [...paths]
}

export const missingGoldenProblems = (
  paths: string[],
  directory: string,
): string[] => {
  assert(directory.length > 0)

  const problems = paths
    .filter((path) => !exists(goldenFileOf(directory, path)))
    .map(
      (path) =>
        `the route ${path} has no golden file at ${goldenFileOf(directory, path)}. A person writes it before the code. Rule EV-01.`,
    )

  assert(problems.length <= paths.length)

  return problems
}
