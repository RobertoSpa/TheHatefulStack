import { type Outcome } from '../gates.ts'
import { exists, readText } from '../io.ts'
import { runSuite } from '../suite.ts'
import { missingGoldenProblems, recordPathsOf, treePathsOf } from './golden.ts'
import { goldenDifference, goldenFileOf } from './goldenChecks.ts'
import { type Policy } from './policyChecks.ts'
import { titleProblems } from './treeChecks.ts'
import { type RouteReading } from './treeShared.ts'
import assert from 'node:assert'

// The content of each route. The suite e2e/golden.e2e.ts writes it, and the gate tree reads it.
export type GoldenReport = { routes: Record<string, GoldenRoute> }
type GoldenRoute = RouteReading & { aria: string; focus: string }

export const GOLDEN_REPORT = 'reports/golden.json'
const GOLDEN_SUITE = 'e2e/golden.e2e.ts'

const differenceProblems = (
  path: string,
  observed: GoldenRoute,
  golden: Policy['golden'],
): string[] => {
  assert(path.startsWith('/'))
  assert(typeof observed.aria === 'string')
  assert(typeof observed.focus === 'string')

  const compares = [
    [golden.aria_directory, observed.aria, 'accessibility tree', 'NAV-07'],
    [golden.focus_directory, observed.focus, 'focus order', 'FOC-01'],
  ] as const

  return compares.flatMap(([directory, content, name, rule]) => {
    const file = goldenFileOf(directory, path)
    const difference = goldenDifference(readText(file), content)

    return difference === undefined
      ? []
      : [
          `the ${name} of the route ${path} is not the same as ${file}: ${difference}. Correct the route, or a person changes the golden file. Rule ${rule}.`,
        ]
  })
}

// recordPaths holds the routes that have golden files.
const compareRoutes = (recordPaths: string[], policy: Policy): Outcome => {
  const run = runSuite(GOLDEN_SUITE, GOLDEN_REPORT)

  if (run.kind !== 'passed') {
    return {
      notes: [],
      problems: [
        `${run.summary}, so no accessibility tree exists. Correct the first failure of the suite output below. Rule NAV-07.`,
        ...run.output,
      ],
    }
  }

  const { routes } = JSON.parse(readText(GOLDEN_REPORT)) as GoldenReport
  const observed = Object.entries(routes)

  assert(observed.length === treePathsOf(policy.criticality.file).length)
  assert(observed.length >= recordPaths.length)

  return {
    notes: [
      `${observed.length} routes read, ${recordPaths.length} of them with golden files`,
    ],
    problems: [
      ...titleProblems(
        Object.fromEntries(observed.map(([path, { title }]) => [path, title])),
      ),
      ...observed.flatMap(([path, route]) => [
        ...route.problems,
        ...(recordPaths.includes(path)
          ? differenceProblems(path, route, policy.golden)
          : []),
      ]),
    ],
  }
}

export const checkTree = (policy: Policy): Outcome => {
  assert(policy.golden.aria_directory.length > 0)
  assert(policy.criticality.file.length > 0)

  if (!exists(policy.criticality.file)) {
    return {
      notes: [],
      problems: [`${policy.criticality.file} is missing. Rule CLS-01.`],
    }
  }

  const paths = recordPathsOf(policy.criticality.file)

  const missing = [
    policy.golden.aria_directory,
    policy.golden.focus_directory,
  ].flatMap((directory) => missingGoldenProblems(paths, directory))

  return missing.length === 0
    ? compareRoutes(paths, policy)
    : { notes: [], problems: missing }
}
