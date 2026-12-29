import { liveDeviations, readDeviations } from '../deviations.ts'
import { type Outcome } from '../gates.ts'
import {
  execute,
  type Execution,
  readText,
  readYaml,
  requestText,
  today,
} from '../io.ts'
import {
  type DependencyRecord,
  knipProblems,
  osvProblems,
  type PackageJson,
  pinProblems,
  recordProblems,
  ticketProblems,
} from './depsChecks.ts'
import {
  type MaintainedAnswers,
  maintainedOutcome,
  sourceProjectsOf,
} from './maintainedChecks.ts'
import { acceptedVulnerabilities } from './policy.ts'
import { type Policy } from './policyChecks.ts'
import assert from 'node:assert'

const PACKAGE_PATH = 'package.json'
const LOCKFILE_PATH = 'pnpm-lock.yaml'
const TICKETS_LISTED_MAX = 1_000
const DEPS_DEV_URL = 'https://api.deps.dev/v3'

const osvExecution = (policy: Policy): Execution => {
  assert(policy.dependency.licenses_allowed.length > 0)

  return execute('osv-scanner', [
    'scan',
    'source',
    '--format',
    'json',
    '--lockfile',
    LOCKFILE_PATH,
    `--licenses=${policy.dependency.licenses_allowed.join(',')}`,
  ])
}

const openTicketProblems = (policy: Policy): string[] => {
  assert(policy.vulnerability.accept_file.length > 0)

  const accepted = acceptedVulnerabilities(policy.vulnerability.accept_file)

  if (accepted.length === 0) {
    return []
  }

  return ticketProblems(
    accepted,
    execute('gh', [
      'issue',
      'list',
      '--label',
      'security',
      '--state',
      'open',
      '--limit',
      String(TICKETS_LISTED_MAX),
      '--json',
      'body,title',
    ]),
  )
}

const maintainedAnswersOf = async (
  name: string,
  version: string,
): Promise<MaintainedAnswers> => {
  assert(name.length > 0)
  assert(version.length > 0)

  const answer = await requestText(
    `${DEPS_DEV_URL}/systems/npm/packages/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`,
  )
  const projects = await Promise.all(
    sourceProjectsOf(answer).map((id) =>
      requestText(`${DEPS_DEV_URL}/projects/${encodeURIComponent(id)}`),
    ),
  )

  return { name, projects, version: answer }
}

export const checkDeps = async (policy: Policy): Promise<Outcome> => {
  assert(policy.dependency.records.length > 0)
  assert(policy.dependency.min_lines_replaced > 0)

  const packageJson = JSON.parse(readText(PACKAGE_PATH)) as PackageJson
  const records = readYaml<DependencyRecord[]>(policy.dependency.records)
  const versions = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  }
  const maintained = maintainedOutcome(
    await Promise.all(
      Object.entries(versions).map(([name, version]) =>
        maintainedAnswersOf(name, version),
      ),
    ),
    records,
    liveDeviations(readDeviations(policy.deviation.file), today()),
    policy.dependency.scorecard_min,
  )
  const problems = [
    ...recordProblems(policy.dependency, packageJson, records),
    ...pinProblems(packageJson),
    ...knipProblems(
      execute('pnpm', [
        'exec',
        'knip',
        '--no-progress',
        '--exclude',
        'cycles',
        '--reporter',
        'json',
      ]),
    ),
    ...osvProblems(osvExecution(policy)),
    ...openTicketProblems(policy),
    ...maintained.problems,
  ]

  assert(Array.isArray(records))

  return { notes: maintained.notes, problems }
}
