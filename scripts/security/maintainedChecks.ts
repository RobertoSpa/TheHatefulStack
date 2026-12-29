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
  scorecard?: {
    checks?: Array<{ name: string; score: number }>
    overallScore?: number
  }
}

type Version = {
  relatedProjects?: Array<{
    projectKey: { id: string }
    relationType: string
  }>
}

const MAINTAINED_RULE = 'DEP-12'
const SCORECARD_RULE = 'DEP-13'
const REQUEST_RULES: RuleIds = [MAINTAINED_RULE, SCORECARD_RULE]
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

const maintainedScoresOf = (project: Execution): number[] => {
  assert(Number.isInteger(project.status))

  const checks = parseJson<Project>(project.stdout)?.scorecard?.checks ?? []

  assert(Array.isArray(checks))

  // Scorecard gives -1 for a check with no result.
  return checks
    .filter((check) => check.name === 'Maintained')
    .map((check) => check.score)
    .filter((score) => score >= SCORE_LOWEST)
}

const scorecardScoresOf = (project: Execution): number[] => {
  assert(Number.isInteger(project.status))

  const score = parseJson<Project>(project.stdout)?.scorecard?.overallScore
  // Scorecard gives -1 when no check has a result.
  const scores = score !== undefined && score >= SCORE_LOWEST ? [score] : []

  assert(scores.length <= 1)

  return scores
}

const requestProblems = ({
  name,
  projects,
  version,
}: MaintainedAnswers): string[] => {
  assert(name.length > 0)
  assert(Array.isArray(projects))

  const [error] = [version, ...projects].flatMap((answer) => errorsOf(answer))

  return error === undefined
    ? []
    : [
        ruleLine(
          REQUEST_RULES,
          'deps.dev',
          `the request for ${name} failed: ${error}`,
        ),
      ]
}

const maintainedProblems = (
  { name, projects }: MaintainedAnswers,
  kept: Set<string>,
): string[] => {
  assert(name.length > 0)
  assert(kept instanceof Set)

  const scores = projects.flatMap((project) => maintainedScoresOf(project))

  return scores.includes(SCORE_LOWEST) && !kept.has(name)
    ? [
        ruleLine(
          [MAINTAINED_RULE],
          'deps.dev',
          `${name} has a source repository with the Maintained score ${SCORE_LOWEST}`,
        ),
      ]
    : []
}

const scorecardProblems = (
  { name, projects }: MaintainedAnswers,
  kept: Set<string>,
  scoreMin: number,
): string[] => {
  assert(name.length > 0)
  assert(kept instanceof Set)

  const lowest = Math.min(
    ...projects.flatMap((project) => scorecardScoresOf(project)),
  )

  return lowest < scoreMin && !kept.has(name)
    ? [
        ruleLine(
          [SCORECARD_RULE],
          'deps.dev',
          `${name} has a source repository with the Scorecard score ${lowest}, policy wants ${scoreMin} or more`,
        ),
      ]
    : []
}

const unscoredNotes = (
  answers: MaintainedAnswers[],
  label: string,
  scoresOf: (project: Execution) => number[],
): string[] => {
  assert(Array.isArray(answers))
  assert(label.length > 0)

  const unscored = answers
    .filter((answer) => requestProblems(answer).length === 0)
    .filter(({ projects }) => projects.flatMap(scoresOf).length === 0)
    .map(({ name }) => name)

  return unscored.length > 0
    ? [
        `${unscored.length} of ${answers.length} dependencies have no ${label} score: ${unscored.join(', ')}`,
      ]
    : []
}

const keptNamesOf = (
  records: DependencyRecord[],
  deviations: Deviation[],
  field: 'low_score' | 'unmaintained',
  rule: string,
): Set<string> => {
  assert(Array.isArray(records))
  assert(Array.isArray(deviations))

  const names = records
    .filter(
      (record) =>
        (record[field] ?? '').length > 0 ||
        deviates(deviations, rule, record.name),
    )
    .map(({ name }) => name)

  return new Set(names)
}

export const maintainedOutcome = (
  answers: MaintainedAnswers[],
  records: DependencyRecord[],
  deviations: Deviation[],
  scoreMin: number,
): Outcome => {
  assert(Array.isArray(answers))
  assert(scoreMin >= SCORE_LOWEST)

  const unmaintained = keptNamesOf(
    records,
    deviations,
    'unmaintained',
    MAINTAINED_RULE,
  )
  const lowScore = keptNamesOf(records, deviations, 'low_score', SCORECARD_RULE)
  const problems = answers.flatMap((answer) => {
    const failures = requestProblems(answer)

    return failures.length > 0
      ? failures
      : [
          ...maintainedProblems(answer, unmaintained),
          ...scorecardProblems(answer, lowScore, scoreMin),
        ]
  })

  assert(problems.every((problem) => problem.length > 0))

  return {
    notes: [
      ...unscoredNotes(answers, 'Maintained', maintainedScoresOf),
      ...unscoredNotes(answers, 'Scorecard', scorecardScoresOf),
    ],
    problems,
  }
}
