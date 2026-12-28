import {
  type Deviation,
  deviationProblems,
  readDeviations,
} from '../deviations.ts'
import { safeDirectionProblems } from '../directions.ts'
import { type Outcome } from '../gates.ts'
import { onMain } from '../git.ts'
import { exists, readText, today } from '../io.ts'
import { POLICY_PATHS } from '../policies.ts'
import { parseRules, unparsedProblems } from '../rules.ts'
import { workflowScheduleProblems } from '../schedule.ts'
import {
  codeRemovalProblems,
  codesOf,
  constantProblems,
  fallbackProblems,
  limitsOf,
  messageProblems,
  setupImportProblems,
} from './policyChecks.ts'
import { type Policy } from './shared.ts'
import assert from 'node:assert'
import { parse as parseYaml } from 'yaml'

const RULES_PATH = 'docs/agents/resilience.md'
const WORKFLOW_PATH = '.github/workflows/resilience.yml'
const INDEX_PATH = 'index.html'
const TIMEOUT_CALL = 'AbortSignal.timeout(TIMEOUT_MS)'

const recordFilesProblems = (policy: Policy): string[] => {
  assert(policy.routes.file.length > 0)
  assert(policy.deviation.file.length > 0)

  const paths = [
    policy.boundary.file,
    policy.detection.reporter,
    policy.deviation.file,
    policy.error.file,
    policy.error.parser,
    policy.error.result_file,
    policy.fault.suite,
    policy.network.client,
    policy.routes.file,
    ...policy.network.sign_in_libraries.map((library) => library.setup_file),
  ]

  return paths
    .filter((path) => !exists(path))
    .map(
      (path) =>
        `the policy names ${path} and the file is missing. Rule RSOT-01.`,
    )
}

const signInProblems = (policy: Policy): string[] => {
  assert(Array.isArray(policy.network.sign_in_libraries))

  return policy.network.sign_in_libraries
    .filter((library) => exists(library.setup_file))
    .flatMap((library) =>
      setupImportProblems(readText(library.setup_file), library),
    )
}

const nativeProblems = (policy: Policy): string[] => {
  assert(policy.network.timeout_ms > 0)
  assert(policy.boundary.max_resets >= 0)

  const client = readText(policy.network.client)
  const problems = [
    ...constantProblems(client, policy.network.client, {
      BACKOFF_BASE_MS: policy.network.backoff_base_ms,
      RETRY_BUDGET_PER_TAB: policy.network.retry_budget_per_tab,
      RETRY_MAX: policy.network.retry_max,
      RETRY_METHODS: policy.network.retry_methods,
      TIMEOUT_MS: policy.network.timeout_ms,
    }),
    ...constantProblems(readText(policy.boundary.file), policy.boundary.file, {
      RESETS_MAX: policy.boundary.max_resets,
    }),
    ...fallbackProblems(
      readText(INDEX_PATH),
      policy.boundary.fallback_text,
      policy.boundary.fallback_delay_ms,
    ),
  ]

  if (!client.includes(TIMEOUT_CALL)) {
    problems.push(
      `${policy.network.client} does not call ${TIMEOUT_CALL}. Rule NET-01.`,
    )
  }

  return problems
}

const codeProblems = (policy: Policy): string[] => {
  assert(policy.error.file.length > 0)

  const now = readText(policy.error.file)
  const [main] = onMain([policy.error.file]).texts
  const problems = messageProblems(now)

  if (main !== undefined) {
    problems.push(...codeRemovalProblems(codesOf(now), codesOf(main)))
  }

  return problems
}

const directionProblems = (
  policy: Policy,
  deviations: Deviation[],
): string[] => {
  assert(policy.version >= 1)
  assert(Array.isArray(deviations))

  const [main] = onMain([POLICY_PATHS.resilience]).texts

  if (main === undefined) {
    return []
  }

  return safeDirectionProblems(
    limitsOf(policy),
    limitsOf(parseYaml(main) as Policy),
    'RSOT-04',
    deviations,
  )
}

export const checkPolicy = (policy: Policy): Outcome => {
  assert(policy.gates.length > 0)

  const rulesText = readText(RULES_PATH)
  const rules = parseRules(rulesText)
  const deviations = readDeviations(policy.deviation.file)
  const problems = [
    ...unparsedProblems(rulesText, rules, 'DOC-01'),
    ...recordFilesProblems(policy),
    ...nativeProblems(policy),
    ...signInProblems(policy),
    ...workflowScheduleProblems(policy.schedule, WORKFLOW_PATH, 'RSOT-01'),
    ...codeProblems(policy),
    ...directionProblems(policy, deviations),
    ...deviationProblems(deviations, {
      ids: { expiry: 'RDEV-01', fields: 'RDEV-01', mandatory: 'RDEV-01' },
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
