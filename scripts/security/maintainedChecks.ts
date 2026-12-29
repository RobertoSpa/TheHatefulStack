import { deviates, type Deviation } from '../deviations.ts'
import { type Outcome } from '../gates.ts'
import { type Execution, parseJson } from '../io.ts'
import { type DependencyRecord } from './depsChecks.ts'
import { type RuleIds, ruleLine } from './toolChecks.ts'
import assert from 'node:assert'

export type MaintainedAnswers = {
  name: string
  projects: Execution[]
  version: Execution
}

type Project = {
  scorecard?: { checks?: Array<{ name: string; score: number }> }
}

type Version = {
  relatedProjects?: Array<{
    projectKey: { id: string }
    relationType: string
  }>
}

const MAINTAINED_RULE = 'DEP-12'
const MAINTAINED_RULES: RuleIds = [MAINTAINED_RULE]
const SCORE_LOWEST = 0
// deps.dev holds no data for the package or the repository, which is not a failure.
const NOT_FOUND_STATUS = 404

export const sourceProjectsOf = (version: Execution): string[] => {
  assert(Number.isInteger(version.status))

  const related = parseJson<Version>(version.stdout)?.relatedProjects ?? []
  const ids = related
    .filter((project) => project.relationType === 'SOURCE_REPO')
    .map((project) => project.projectKey.id)

  assert(ids.every((id) => id.length > 0))

  return [...new Set(ids)]
}

const errorsOf = (answer: Execution): string[] => {
  assert(Number.isInteger(answer.status))

  if (answer.status === NOT_FOUND_STATUS) {
    return []
  }

  if (answer.status !== 0) {
    assert(answer.output.length > 0)

    return [answer.output]
  }

  return parseJson<Project | Version>(answer.stdout) === undefined
    ? ['the answer is not JSON']
    : []
}

const scoresOf = (project: Execution): number[] => {
  assert(Number.isInteger(project.status))

  const checks = parseJson<Project>(project.stdout)?.scorecard?.checks ?? []

  assert(Array.isArray(checks))

  // Scorecard gives -1 for a check with no result.
  return checks
    .filter((check) => check.name === 'Maintained')
    .map((check) => check.score)
    .filter((score) => score >= SCORE_LOWEST)
}

const problemsOf = (
  { name, projects, version }: MaintainedAnswers,
  kept: Set<string>,
): string[] => {
  assert(name.length > 0)
  assert(kept instanceof Set)

  const [error] = [version, ...projects].flatMap((answer) => errorsOf(answer))

  if (error !== undefined) {
    return [
      ruleLine(
        MAINTAINED_RULES,
        'deps.dev',
        `the request for ${name} failed: ${error}`,
      ),
    ]
  }

  const scores = projects.flatMap((project) => scoresOf(project))

  return scores.includes(SCORE_LOWEST) && !kept.has(name)
    ? [
        ruleLine(
          MAINTAINED_RULES,
          'deps.dev',
          `${name} has a source repository with the Maintained score ${SCORE_LOWEST}`,
        ),
      ]
    : []
}

const hasNoScore = ({ projects, version }: MaintainedAnswers): boolean => {
  assert(Number.isInteger(version.status))
  assert(Array.isArray(projects))

  const errors = [version, ...projects].flatMap((answer) => errorsOf(answer))
  const scores = projects.flatMap((project) => scoresOf(project))

  return errors.length === 0 && scores.length === 0
}

const keptNamesOf = (
  records: DependencyRecord[],
  deviations: Deviation[],
): Set<string> => {
  assert(Array.isArray(records))
  assert(Array.isArray(deviations))

  const names = records
    .filter(
      ({ name, unmaintained = '' }) =>
        unmaintained.length > 0 || deviates(deviations, MAINTAINED_RULE, name),
    )
    .map(({ name }) => name)

  return new Set(names)
}

export const maintainedOutcome = (
  answers: MaintainedAnswers[],
  records: DependencyRecord[],
  deviations: Deviation[],
): Outcome => {
  assert(Array.isArray(answers))
  assert(Array.isArray(records))

  const kept = keptNamesOf(records, deviations)
  const problems = answers.flatMap((answer) => problemsOf(answer, kept))
  const unscored = answers
    .filter((answer) => hasNoScore(answer))
    .map(({ name }) => name)

  assert(problems.length + unscored.length <= answers.length)

  const notes =
    unscored.length > 0
      ? [
          `${unscored.length} of ${answers.length} dependencies have no Maintained score: ${unscored.join(', ')}`,
        ]
      : []

  return { notes, problems }
}
