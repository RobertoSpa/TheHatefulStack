import {
  type Deviation,
  deviationProblems,
  readDeviations,
} from '../deviations.ts'
import { safeDirectionProblems } from '../directions.ts'
import { gateProblems, workflowProblems } from '../gateChecks.ts'
import { type Outcome } from '../gates.ts'
import { onMain } from '../git.ts'
import { exists, readText, today } from '../io.ts'
import { POLICY_PATHS } from '../policies.ts'
import { bundlePathsOf, readRecords } from '../routes.ts'
import { parseRules, unparsedProblems } from '../rules.ts'
import { workflowScheduleProblems } from '../schedule.ts'
import {
  limitsOf,
  numberProblems,
  routeRecordProblems,
} from './policyChecks.ts'
import { type Policy, problem, type RouteRecord, RULES_PATH } from './shared.ts'
import assert from 'node:assert'
import { parse as parseYaml } from 'yaml'

const WORKFLOW_PATH = '.github/workflows/timing.yml'

const fileProblems = (policy: Policy): string[] => {
  assert(policy.lab.suite.length > 0)
  assert(policy.deviation.file.length > 0)

  const paths = [policy.lab.suite, policy.deviation.file, policy.routes.file]

  return paths
    .filter((path) => !exists(path))
    .map((path) =>
      problem(
        `the policy names ${path} and the file is missing`,
        `Create ${path}, or correct the path in timing/policy.yaml`,
        'TSOT-01',
      ),
    )
}

const directionProblems = (
  policy: Policy,
  deviations: Deviation[],
): string[] => {
  assert(policy.version >= 1)
  assert(Array.isArray(deviations))

  const {
    ref,
    texts: [main],
  } = onMain([POLICY_PATHS.timing])

  if (ref === undefined) {
    return [
      problem(
        'git has no main and no origin/main to compare with',
        'Run git fetch origin main',
        'TSOT-03',
      ),
    ]
  }

  if (main === undefined) {
    return []
  }

  return safeDirectionProblems(
    limitsOf(policy),
    limitsOf(parseYaml(main) as Policy),
    'TSOT-03',
    deviations,
  )
}

export const checkPolicy = (policy: Policy, gateNames: string[]): Outcome => {
  assert(policy.gates.length > 0)
  assert(gateNames.length > 0)

  const rulesText = readText(RULES_PATH)
  const rules = parseRules(rulesText)
  const deviations = readDeviations(policy.deviation.file)
  const problems = [
    ...unparsedProblems(rulesText, rules, 'DOC-01'),
    ...gateProblems(policy.gates, gateNames, () => 'TSOT-02', problem),
    ...numberProblems(policy),
    ...fileProblems(policy),
    ...(exists(policy.routes.file)
      ? routeRecordProblems(
          readRecords<RouteRecord>(policy.routes.file),
          bundlePathsOf(),
        )
      : []),
    ...(exists(WORKFLOW_PATH)
      ? [
          ...workflowProblems(
            readText(WORKFLOW_PATH),
            'timing',
            { continueOnError: 'TSOT-02', step: 'TSOT-02' },
            problem,
          ),
          ...workflowScheduleProblems(
            policy.schedule,
            WORKFLOW_PATH,
            'TSOT-01',
          ),
        ]
      : [
          problem(
            `${WORKFLOW_PATH} is missing`,
            `Create ${WORKFLOW_PATH} with one step, run: pnpm timing`,
            'TSOT-02',
          ),
        ]),
    ...directionProblems(policy, deviations),
    ...deviationProblems(deviations, {
      ids: { expiry: 'TDEV-01', fields: 'TDEV-01', mandatory: 'TDEV-01' },
      maxDays: policy.deviation.max_days,
      rules,
      todayIso: today(),
    }),
  ]

  assert(rules.length > 0)

  return {
    notes: [
      `${rules.length} rules read`,
      `${deviations.length} deviations read`,
    ],
    problems,
  }
}
