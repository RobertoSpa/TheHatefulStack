import { ROUTE_LIST_PATH } from '../routes.ts'
import {
  type FileGroup,
  KINDS,
  type Policy,
  problem,
  type Route,
} from './shared.ts'
import assert from 'node:assert'

export type PackageManifest = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  sideEffects?: boolean | string[]
}
// Each value is the String() of the resolved Vite option.
export type ResolvedVite = Record<
  | 'assetsInlineLimit'
  | 'manifest'
  | 'modulePreloadPolyfill'
  | 'onLog'
  | 'sourcemap'
  | 'target',
  string
>

const PERCENT = 100
const RECORDS_MAX = 1_000
const FILE_RULES = ['BUD-05', 'BUD-06']

export const bytesOf = (policy: Policy): Array<[string, number]> => {
  assert(policy.routes.length > 0)
  assert(Object.keys(policy.files).length > 0)

  const entries: Array<[string, number]> = [
    ['build.inline_max_bytes', policy.build.inline_max_bytes],
    ['growth.branch_max_bytes', policy.growth.branch_max_bytes],
    ['stage.slack_bytes', policy.stage.slack_bytes],
    ...KINDS.map((kind): [string, number] => [
      `ceiling.${kind}`,
      policy.ceiling[kind],
    ]),
    ...Object.entries(policy.files).flatMap(
      ([name, group]): Array<[string, number]> => [
        [`files.${name}.max_wire`, group.max_wire],
        [`files.${name}.max_raw`, group.max_raw],
      ],
    ),
    ...policy.routes.flatMap((route) =>
      KINDS.map((kind): [string, number] => [
        `routes ${route.path} budget.${kind}`,
        route.budget[kind],
      ]),
    ),
  ]

  assert(entries.length > KINDS.length)

  return entries
}

export const integerProblems = (policy: Policy): string[] => {
  const entries = bytesOf(policy)

  assert(entries.length > 0)

  const problems = entries
    .filter(([, value]) => !Number.isInteger(value) || value < 0)
    .map(([key, value]) =>
      problem(
        `${key} is ${value}, and not an integer of bytes`,
        `Set ${key} to an integer of bytes`,
        'BYTE-03',
      ),
    )

  assert(problems.length <= entries.length)

  return problems
}

export const extensionProblems = (
  files: Record<string, FileGroup>,
): string[] => {
  assert(Object.keys(files).length > 0)

  const all = Object.values(files).flatMap((group) => group.extensions)
  const twice = [...new Set(all)].filter(
    (extension) => all.indexOf(extension) !== all.lastIndexOf(extension),
  )

  assert(twice.length <= all.length)

  return twice.map((extension) =>
    problem(
      `the extension ${extension} is in two groups of files`,
      `Keep ${extension} in one group of files`,
      'BYTE-02',
    ),
  )
}

export const fileRuleProblems = (
  files: Record<string, { rule?: string }>,
): string[] => {
  assert(Object.keys(files).length > 0)

  const problems = Object.entries(files).flatMap(([name, { rule }]) => {
    if (rule === undefined) {
      return [
        problem(
          `files.${name} has no rule`,
          `Set files.${name}.rule to ${FILE_RULES.join(' or ')}`,
          'BSOT-01',
        ),
      ]
    }

    return FILE_RULES.includes(rule)
      ? []
      : [
          problem(
            `files.${name}.rule is ${rule}, and it must be ${FILE_RULES.join(' or ')}`,
            `Set files.${name}.rule to ${FILE_RULES.join(' or ')}`,
            'BSOT-01',
          ),
        ]
  })

  assert(problems.length <= Object.keys(files).length)

  return problems
}

export const manifestProblems = (
  manifest: PackageManifest,
  policy: Policy,
): string[] => {
  assert(Array.isArray(policy.packages.denied))
  assert(policy.shake.side_effects.length > 0)

  const versions = { ...manifest.devDependencies, ...manifest.dependencies }
  const problems = Object.keys(versions)
    .filter((name) => policy.packages.denied.includes(name))
    .map((name) =>
      problem(
        `${name} is in packages.denied`,
        `Remove ${name} from package.json`,
        'PKG-02',
      ),
    )

  const wanted = JSON.stringify(policy.shake.side_effects)
  const found = JSON.stringify(manifest.sideEffects)

  if (found !== wanted) {
    problems.push(
      problem(
        `sideEffects of package.json is ${found}, and shake.side_effects is ${wanted}`,
        `Set sideEffects of package.json to ${wanted}`,
        'SHAKE-01',
      ),
    )
  }

  return problems
}

const recordProblems = (route: Route, stage: Policy['stage']): string[] => {
  assert(route.path.length > 0)
  assert(stage.order.length > 0)

  const problems: string[] = []

  if (route.owner.length === 0) {
    problems.push(
      problem(
        `${route.path} has no owner`,
        `Add an owner to the record of ${route.path}`,
        'STG-02',
      ),
    )
  }

  if (!stage.order.includes(route.stage)) {
    problems.push(
      problem(
        `${route.path} has the stage ${route.stage}, which is not in stage.order`,
        `Set the stage of ${route.path} to a name of stage.order`,
        'STG-02',
      ),
    )
  }

  return problems
}

const marginProblems = (route: Route, policy: Policy): string[] => {
  const percent = policy.stage.margin[route.stage]

  assert(route.path.length > 0)

  if (percent === undefined) {
    return []
  }

  assert(Number.isInteger(percent))

  return KINDS.flatMap((kind) => {
    // The division rounds down, so the budget never goes past the margin.
    const permitted = Math.floor(
      (policy.ceiling[kind] * (PERCENT - percent)) / PERCENT,
    )

    return route.budget[kind] > permitted
      ? [
          problem(
            `${route.path} has a ${kind} budget of ${route.budget[kind]}. The stage ${route.stage} permits ${permitted}`,
            `Set the ${kind} budget of ${route.path} to ${permitted} or less`,
            'STG-04',
          ),
        ]
      : []
  })
}

// The records and the route list name the same paths.
const routeListProblems = (
  recordPaths: string[],
  routePaths: string[],
): string[] => {
  assert(recordPaths.length > 0)
  assert(routePaths.length > 0)

  return [
    ...routePaths
      .filter((path) => !recordPaths.includes(path))
      .map((path) =>
        problem(
          `${path} of ${ROUTE_LIST_PATH} has no record in routes`,
          `Add a record for ${path} to routes`,
          'STG-01',
        ),
      ),
    ...recordPaths
      .filter((path) => !routePaths.includes(path))
      .map((path) =>
        problem(
          `${path} has a record in routes and is not in ${ROUTE_LIST_PATH}`,
          `Add ${path} to ${ROUTE_LIST_PATH}, or remove its record from routes`,
          'STG-01',
        ),
      ),
  ]
}

export const routeRecordProblems = (
  policy: Policy,
  pages: string[],
  resiliencePaths: string[],
  routePaths: string[],
): string[] => {
  assert(policy.routes.length > 0)
  assert(pages.length <= RECORDS_MAX)

  const paths = policy.routes.map((route) => route.path)
  const pageRecords = new Set(policy.routes.map((route) => route.page))
  const problems = [
    ...pages
      .filter((page) => !pageRecords.has(page))
      .map((page) =>
        problem(
          `src/pages/${page} has no record in routes`,
          `Add a record for src/pages/${page} to routes`,
          'STG-01',
        ),
      ),
    ...resiliencePaths
      .filter((path) => !paths.includes(path))
      .map((path) =>
        problem(
          `${path} of resilience/routes.yaml has no record in routes`,
          `Add a record for ${path} to routes`,
          'STG-01',
        ),
      ),
    ...routeListProblems(paths, routePaths),
    ...paths
      .filter((path, index) => paths.indexOf(path) !== index)
      .map((path) =>
        problem(
          `${path} has two records in routes`,
          `Remove one record of ${path} from routes`,
          'STG-02',
        ),
      ),
  ]

  for (const route of policy.routes) {
    problems.push(
      ...recordProblems(route, policy.stage),
      ...marginProblems(route, policy),
    )
  }

  return problems
}

export const viteProblems = (
  resolved: ResolvedVite,
  policy: Policy,
): string[] => {
  assert(policy.build.target.length > 0)
  assert(resolved.onLog.length > 0)

  const wanted: Array<[keyof ResolvedVite, string, string]> = [
    ['assetsInlineLimit', String(policy.build.inline_max_bytes), 'BSOT-01'],
    ['manifest', 'true', 'BSOT-01'],
    ['modulePreloadPolyfill', 'false', 'BLD-05'],
    ['onLog', 'true', 'BSOT-01'],
    ['sourcemap', policy.build.sourcemap, 'BSOT-01'],
    ['target', policy.build.target, 'BSOT-01'],
  ]

  return wanted
    .filter(([key, value]) => resolved[key] !== value)
    .map(([key, value, rule]) =>
      problem(
        `vite.config.ts gives build.${key} ${resolved[key]}, and the policy gives ${value}`,
        `Set build of vite.config.ts to bundleBuild() with no override of ${key}`,
        rule,
      ),
    )
}
