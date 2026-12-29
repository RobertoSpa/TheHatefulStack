import { baselinePathOf } from '../baselines.ts'
import {
  type Deviation,
  deviationProblems,
  readDeviations,
} from '../deviations.ts'
import { safeDirectionProblems } from '../directions.ts'
import { type Outcome } from '../gates.ts'
import { onMain, trackedFiles } from '../git.ts'
import { exists, parseJson, readText, readYaml, today } from '../io.ts'
import { missingCheckProblems } from '../namedChecks.ts'
import { POLICY_PATHS } from '../policies.ts'
import { bundlePathsOf, readRecords } from '../routes.ts'
import {
  citationProblems,
  collisionProblems,
  identifiersOf,
  parseRules,
  RULE_FILES,
  type RuleSource,
  unparsedProblems,
} from '../rules.ts'
import { workflowScheduleProblems } from '../schedule.ts'
import { routeStatesOf, STATES_PATH, type StatesRecord } from '../states.ts'
import { limitsOf, removedLevelProblems } from './directionChecks.ts'
import {
  type AcceptedVulnerability,
  acceptedVulnerabilityProblems,
  binaryArtifactProblems,
  type Dependabot,
  dependabotProblems,
  type Policy,
  type Workspace,
  workspaceProblems,
} from './policyChecks.ts'
import { type Linter } from 'eslint'
import assert from 'node:assert'
import { createRequire } from 'node:module'
import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'

const RULES_PATH = 'docs/agents/security.md'
const WORKFLOW_PATH = '.github/workflows/security.yml'
// The file that tests the citation check holds citations of rules that do not
// exist. Every other tracked file is read.
const FIXTURE_PATH = 'scripts/rules.test.ts'
const CITED_EXTENSIONS = ['.md', '.ts', '.py', '.yaml', '.yml']
const CITED_FILES_MAX = 10_000
const WORKSPACE_PATH = 'pnpm-workspace.yaml'
const DEPENDABOT_PATH = '.github/dependabot.yml'
const FORBIDDEN_IGNORE_FILES = [
  '.trivyignore',
  '.trivyignore.yaml',
  '.snyk',
  '.grype.yaml',
  '.gitleaksignore',
  '.semgrepignore',
]
const ACCEPTED_MAX = 1_000
const PACKAGE_PATH = 'package.json'
const ESLINT_CONFIG_PATH = 'eslint.config.js'
// The import is relative to this file, and tsc does not type-check the rule files that it loads.
const ESLINT_CONFIG_IMPORT = '../../eslint.config.js'
const ESLINT_OFF: Linter.RuleEntry[] = ['off', 0]

type AcceptFile = {
  IgnoredVulns?: Array<{
    id: string
    ignoreUntil?: Date | string
    reason?: string
  }>
}

const isoDate = (value: Date | string | undefined): string | undefined => {
  assert(
    value === undefined || typeof value === 'string' || value instanceof Date,
  )

  const text = value instanceof Date ? value.toISOString().slice(0, 10) : value

  assert(text === undefined || text.length === 10)

  return text
}

export const acceptedVulnerabilities = (
  path: string,
): AcceptedVulnerability[] => {
  assert(path.endsWith('.toml'))

  if (!exists(path)) {
    return []
  }

  const file = parseToml(readText(path)) as AcceptFile
  const entries = (file.IgnoredVulns ?? []).map((entry) => {
    const ignoreUntil = isoDate(entry.ignoreUntil)

    return {
      id: entry.id,
      ...(ignoreUntil === undefined ? {} : { ignoreUntil }),
      ...(entry.reason === undefined ? {} : { reason: entry.reason }),
    }
  })

  assert(entries.length <= ACCEPTED_MAX)

  return entries
}

const forbiddenIgnoreFileProblems = (): string[] => {
  const present = FORBIDDEN_IGNORE_FILES.filter((path) => exists(path))

  assert(present.length <= FORBIDDEN_IGNORE_FILES.length)

  return present.map(
    (path) => `${path} exists, the one accept file is osv-scanner.toml`,
  )
}

const isCitedFile = (path: string): boolean => {
  assert(path.length > 0)

  if (path === FIXTURE_PATH) {
    return false
  }

  const cited = CITED_EXTENSIONS.some((extension) => path.endsWith(extension))

  assert(typeof cited === 'boolean')

  return cited
}

const citedSources = (tracked: string[]): RuleSource[] => {
  assert(tracked.length > 0)
  assert(tracked.length <= CITED_FILES_MAX)

  const sources = tracked
    .filter((path) => isCitedFile(path))
    .map((path) => ({ file: path, text: readText(path) }))

  assert(sources.length <= tracked.length)

  return sources
}

const directionProblems = (
  policy: Policy,
  deviations: Deviation[],
): string[] => {
  assert(policy.gates.length > 0)
  assert(Array.isArray(deviations))

  const [main] = onMain([POLICY_PATHS.security]).texts

  if (main === undefined) {
    return []
  }

  const base = parseYaml(main) as Policy

  return [
    ...safeDirectionProblems(
      limitsOf(policy),
      limitsOf(base),
      'SOT-05',
      deviations,
    ),
    ...removedLevelProblems(policy, base, deviations),
  ]
}

const packageScripts = (): Set<string> => {
  const file = parseJson<{ scripts?: Record<string, string> }>(
    readText(PACKAGE_PATH),
  )

  assert(file !== undefined, `${PACKAGE_PATH} does not parse`)

  const scripts = new Set(Object.keys(file.scripts ?? {}))

  assert(scripts.size > 0, `${PACKAGE_PATH} holds no script`)

  return scripts
}

const enabledEslintRules = (): Set<string> => {
  const loaded = createRequire(import.meta.url)(ESLINT_CONFIG_IMPORT) as {
    default: Linter.Config[]
  }
  const config = loaded.default

  assert(Array.isArray(config), `${ESLINT_CONFIG_PATH} exports no array`)

  const enabled = new Set<string>()

  for (const block of config) {
    for (const [id, entry] of Object.entries(block.rules ?? {})) {
      const level = Array.isArray(entry) ? entry[0] : entry

      if (level !== undefined && !ESLINT_OFF.includes(level)) {
        enabled.add(id)
      }
    }
  }

  assert(enabled.size > 0, `${ESLINT_CONFIG_PATH} turns no rule on`)

  return enabled
}

export const checkPolicy = (policy: Policy): Outcome => {
  assert(policy.deviation.file.length > 0)
  assert(policy.vulnerability.accept_file.length > 0)

  const rulesText = readText(RULES_PATH)
  const rules = parseRules(rulesText)
  const categories = new Map(rules.map((rule) => [rule.id, rule.category]))
  const ruleSources = RULE_FILES.map((file) => ({
    file,
    text: readText(file),
  }))
  const known = identifiersOf(ruleSources)
  const tracked = trackedFiles()
  const deviations = readDeviations(policy.deviation.file)
  const date = today()
  const paths = bundlePathsOf()
  const states = routeStatesOf(readRecords<StatesRecord>(STATES_PATH), paths)
  const problems = [
    ...unparsedProblems(rulesText, rules, 'DOC-01'),
    ...citationProblems(citedSources(tracked), known, 'DOC-02'),
    ...collisionProblems(ruleSources, 'DOC-03'),
    ...missingCheckProblems(
      ruleSources,
      {
        eslintRules: enabledEslintRules(),
        scripts: packageScripts(),
        tracked,
      },
      'DOC-04',
    ),
    ...directionProblems(policy, deviations),
    ...workspaceProblems(policy, readYaml<Workspace>(WORKSPACE_PATH)),
    ...dependabotProblems(policy, readYaml<Dependabot>(DEPENDABOT_PATH)),
    ...workflowScheduleProblems(policy.schedule, WORKFLOW_PATH, 'SOT-01'),
    ...deviationProblems(deviations, {
      ids: { expiry: 'DEV-03', fields: 'DEV-01', mandatory: 'DEV-02' },
      maxDays: policy.deviation.max_days,
      rules,
      todayIso: date,
    }),
    ...acceptedVulnerabilityProblems(
      policy,
      acceptedVulnerabilities(policy.vulnerability.accept_file),
      date,
    ),
    ...forbiddenIgnoreFileProblems(),
    ...binaryArtifactProblems(policy, tracked, [
      ...paths.map((path) => baselinePathOf(path)),
      ...states.map(({ path, state }) => baselinePathOf(path, state.name)),
    ]),
  ]

  assert(categories.size > 0, `${RULES_PATH} holds no rule`)

  return { notes: [], problems }
}
