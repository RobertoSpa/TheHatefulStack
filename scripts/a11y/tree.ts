import { type Outcome } from '../gates.ts'
import { exists, readText } from '../io.ts'
import { runSuite } from '../suite.ts'
import { missingGoldenProblems, recordPathsOf } from './golden.ts'
import { goldenDifference, goldenFileOf } from './goldenChecks.ts'
import { type Policy } from './policyChecks.ts'
import assert from 'node:assert'

// The content of each route. The suite e2e/golden.e2e.ts writes it, and the gate tree reads it.
export type GoldenReport = { routes: Record<string, GoldenRoute> }
type GoldenRoute = { aria: string; focus: string }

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

const compareRoutes = (paths: string[], golden: Policy['golden']): Outcome => {
  assert(paths.length > 0)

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

  assert(Object.keys(routes).length === paths.length)

  return {
    notes: [`${paths.length} routes read`],
    problems: Object.entries(routes).flatMap(([path, observed]) =>
      differenceProblems(path, observed, golden),
    ),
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

  if (paths.length === 0) {
    return {
      notes: [
        'no route has a record, so the golden files and the reflow run have nothing to read.',
      ],
      problems: [],
    }
  }

  const missing = [
    policy.golden.aria_directory,
    policy.golden.focus_directory,
  ].flatMap((directory) => missingGoldenProblems(paths, directory))

  return missing.length === 0
    ? compareRoutes(paths, policy.golden)
    : { notes: [], problems: missing }
}
