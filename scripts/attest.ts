import { AGENT_NAMES } from './a11y/attest.ts'
import {
  type AttestationPolicy,
  type AttestRecord,
  type Due,
  kindsOf,
  type RecordKind,
  recordProblems,
} from './attestChecks.ts'
import { type Outcome } from './gates.ts'
import { objectIdAtHead, trackedFiles } from './git.ts'
import { exists, readText, readYaml, today } from './io.ts'
import { type Stop, stopProblems } from './stopChecks.ts'
import assert from 'node:assert'

const PLACES_MAX = 10_000
// The file name of a postmortem that rule INC-01 gives.
const POSTMORTEM_NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/u

const postmortemFiles = (folder: string): string[] => {
  assert(folder.length > 0)
  assert(!folder.startsWith('/'))

  const prefix = `${folder.replace(/\/+$/u, '')}/`
  const files = trackedFiles().filter(
    (path) =>
      path.startsWith(prefix) &&
      POSTMORTEM_NAME.test(path.slice(prefix.length)),
  )

  assert(files.length <= PLACES_MAX)

  return files
}

const placesOf = (
  rule: string,
  kind: RecordKind,
  policy: AttestationPolicy,
  postmortems: string[] | undefined,
): string[] => {
  assert(rule.length > 0)
  assert(kind !== 'merge')
  assert(kind !== 'stop')

  if (kind === 'watched') {
    return policy.watched[rule] ?? []
  }

  assert(
    postmortems !== undefined,
    `${rule} is an incident rule, and the pipeline has no postmortem folder`,
  )

  return postmortems
}

const duesOf = (
  kinds: Record<string, RecordKind>,
  policy: AttestationPolicy,
  postmortems: string[] | undefined,
): Due[] => {
  assert(typeof kinds === 'object')
  assert(policy.file.length > 0)

  const dues: Due[] = []

  for (const [rule, kind] of Object.entries(kinds)) {
    if (kind === 'merge' || kind === 'stop') {
      continue
    }

    for (const place of placesOf(rule, kind, policy, postmortems)) {
      const objectId = objectIdAtHead(place)

      if (objectId !== undefined) {
        dues.push({ expires: kind === 'watched', hash: objectId, place, rule })
      }
    }
  }

  assert(dues.length <= PLACES_MAX)

  return dues
}

const watchedProblems = (
  kinds: Record<string, RecordKind>,
  policy: AttestationPolicy,
): string[] => {
  assert(typeof policy.watched === 'object')
  assert(typeof kinds === 'object')

  const watched = Object.keys(kinds).filter((rule) => kinds[rule] === 'watched')
  const unlisted = watched
    .filter((rule) => !Object.hasOwn(policy.watched, rule))
    .map(
      (rule) =>
        `${rule} is a watched rule, and attestation.watched has no key for it. Rule REC-02.`,
    )
  const absent = Object.entries(policy.watched).flatMap(([rule, paths]) =>
    paths
      .filter((path) => objectIdAtHead(path) === undefined)
      .map(
        (path) =>
          `attestation.watched names ${path} for ${rule}, and HEAD does not hold it. Rule REC-02.`,
      ),
  )

  return [...unlisted, ...absent]
}

export const readStops = (
  file: string,
): { problems: string[]; stops: Stop[] } => {
  assert(file.length > 0)
  assert(file.endsWith('.yaml'))

  if (!exists(file)) {
    return { problems: [`${file} is missing. Rule REC-01.`], stops: [] }
  }

  const stops = readYaml<null | Record<string, string> | Stop[]>(file) ?? []

  if (!Array.isArray(stops)) {
    return { problems: [`${file} is not a list. Rule REC-01.`], stops: [] }
  }

  return { problems: [], stops }
}

const stopFileProblems = (
  kinds: Record<string, RecordKind>,
  policy: AttestationPolicy,
): string[] => {
  assert(typeof kinds === 'object')
  assert(typeof policy === 'object')

  const stopRules = Object.keys(kinds).filter((rule) => kinds[rule] === 'stop')

  if (stopRules.length === 0) {
    return []
  }

  if (policy.stops === undefined) {
    return [
      `${stopRules.join(', ')} records stops, and attestation.stops names no file. Rule REC-01.`,
    ]
  }

  const read = readStops(policy.stops)

  if (read.problems.length > 0) {
    return read.problems
  }

  return stopProblems(read.stops, today())
}

const readRecords = (file: string): AttestRecord[] => {
  assert(file.endsWith('.yaml'))
  assert(exists(file))

  const records = readYaml<AttestRecord[] | null>(file) ?? []

  assert(Array.isArray(records), `${file} is not a list`)

  return records
}

export const checkRecords = (
  rulesPath: string,
  policy: AttestationPolicy,
  postmortems: string | undefined,
): Outcome => {
  assert(rulesPath.endsWith('.md'))
  assert(policy.days > 0)

  const { kinds, problems } = kindsOf(readText(rulesPath))
  const dues = duesOf(
    kinds,
    policy,
    postmortems === undefined ? undefined : postmortemFiles(postmortems),
  )

  if (!exists(policy.file)) {
    return {
      notes: [],
      problems: [...problems, `${policy.file} is missing. Rule REC-02.`],
    }
  }

  const records = readRecords(policy.file)
  const context = {
    agentNames: AGENT_NAMES,
    days: policy.days,
    methods: policy.methods,
    today: today(),
  }

  return {
    notes: [
      `${Object.keys(kinds).length} attested rules, ${dues.length} records due, ${records.length} records`,
    ],
    problems: [
      ...problems,
      ...watchedProblems(kinds, policy),
      ...stopFileProblems(kinds, policy),
      ...recordProblems(records, dues, context),
    ],
  }
}
