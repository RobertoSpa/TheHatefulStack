import assert from 'node:assert'

export type AttestationPolicy = {
  days: number
  file: string
  methods: string[]
  stops?: string
  stops_days?: number
  watched: Record<string, string[]>
}

export type AttestRecord = {
  commit?: string
  date?: string
  hash?: string
  method?: string
  observed?: string
  place?: string
  rule?: string
  signer?: string
}

// One record that the gate expects: a rule, a place, and the hash of that place at HEAD.
export type Due = {
  expires: boolean
  hash: string
  place: string
  rule: string
}

export type RecordContext = {
  agentNames: string[]
  days: number
  methods: string[]
  today: string
}

export type RecordKind = 'incident' | 'merge' | 'stop' | 'watched'

const ATTESTED_LINE = /^- \*\*([A-Z]+-\d{2}) \([A-Z], attested\b[^\n]*$/gmu
const KIND = /Record: (\w+)\.$/u
const KINDS: RecordKind[] = ['incident', 'merge', 'stop', 'watched']
const REQUIRED_FIELDS = [
  'commit',
  'date',
  'hash',
  'method',
  'observed',
  'place',
  'rule',
  'signer',
] as const
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u
const OBJECT_ID = /^[0-9a-f]{7,40}$/u
const LINES_MAX = 100_000
const MS_PER_DAY = 86_400_000
const EMPTY_ANSWERS = [
  'pass',
  'passed',
  'ok',
  'okay',
  'done',
  'yes',
  'good',
  'fine',
  'n/a',
  'none',
]

export const AGENT_NAMES = ['agent', 'assistant', 'claude', 'copilot', 'bot']

export const isEmptyAnswer = (value: string): boolean => {
  assert(typeof value === 'string')

  const normalized = value.trim().toLowerCase()
  const empty = normalized.length === 0 || EMPTY_ANSWERS.includes(normalized)

  assert(typeof empty === 'boolean')

  return empty
}

export const ageInDays = (date: string, todayIso: string): number => {
  assert(ISO_DATE.test(date))
  assert(ISO_DATE.test(todayIso))

  const start = Date.parse(date)
  const end = Date.parse(todayIso)

  assert(Number.isFinite(start))
  assert(Number.isFinite(end))

  // The division rounds to the nearest whole day.
  return Math.round((end - start) / MS_PER_DAY)
}

const isKind = (value: string): value is RecordKind =>
  (KINDS as string[]).includes(value)

export const kindsOf = (
  rulesText: string,
): { kinds: Record<string, RecordKind>; problems: string[] } => {
  assert(rulesText.length > 0)
  assert(rulesText.length < LINES_MAX * 1_000)

  const kinds: Record<string, RecordKind> = {}
  const problems: string[] = []

  for (const match of rulesText.matchAll(ATTESTED_LINE)) {
    const id = match[1] ?? ''
    const kind = KIND.exec(match[0])?.[1] ?? ''

    assert(id.length > 0)

    if (isKind(kind)) {
      kinds[id] = kind
    } else {
      problems.push(
        `${id} is attested and names no record kind. End the rule line with "Record: merge.", "Record: incident.", "Record: stop.", or "Record: watched.". Rule REC-01.`,
      )
    }
  }

  assert(problems.length <= LINES_MAX)

  return { kinds, problems }
}

const label = (record: AttestRecord): string =>
  `the record of ${record.rule ?? 'no rule'} for ${record.place ?? 'no place'}`

const fieldProblems = (record: AttestRecord): string[] => {
  assert(typeof record === 'object')
  assert(REQUIRED_FIELDS.length > 0)

  return REQUIRED_FIELDS.filter(
    (field) => (record[field] ?? '').trim().length === 0,
  ).map((field) => `${label(record)} has no ${field}. Rule REC-02.`)
}

// A day of the calendar, so that 2026-02-31 does not roll over to March.
export const isCalendarDay = (date: string): boolean => {
  assert(typeof date === 'string')

  if (!ISO_DATE.test(date)) {
    return false
  }

  const parsed = new Date(`${date}T00:00:00Z`)

  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  )
}

const shapeProblems = (
  record: AttestRecord,
  context: RecordContext,
): string[] => {
  assert(isCalendarDay(context.today))
  assert(typeof record === 'object')

  const problems: string[] = []
  const date = record.date ?? ''
  const commit = record.commit ?? ''

  if (date.length > 0 && !(isCalendarDay(date) && date <= context.today)) {
    problems.push(
      `${label(record)} has the date ${date}, which is not a past day as YYYY-MM-DD. Rule REC-02.`,
    )
  }

  if (commit.length > 0 && !OBJECT_ID.test(commit)) {
    problems.push(
      `${label(record)} has the commit ${commit}, which is not a git object id. Rule REC-02.`,
    )
  }

  return problems
}

const signerProblems = (
  record: AttestRecord,
  context: RecordContext,
): string[] => {
  assert(context.agentNames.length > 0)
  assert(typeof record === 'object')

  const words = (record.signer ?? '').toLowerCase().split(/[^a-z]+/u)
  const byAgent = context.agentNames.some((name) => words.includes(name))

  if (!byAgent) {
    return []
  }

  return [
    `${label(record)} is signed by ${record.signer ?? ''}. The party that wrote the code does not sign the proof. Rule REC-04.`,
  ]
}

const contentProblems = (
  record: AttestRecord,
  context: RecordContext,
): string[] => {
  assert(context.methods.length > 0)
  assert(typeof record === 'object')

  const problems: string[] = []
  const method = record.method ?? ''

  if (method.length > 0 && !context.methods.includes(method)) {
    problems.push(
      `${label(record)} has the method ${method}, which attestation.methods does not hold. Rule REC-06.`,
    )
  }

  if (isEmptyAnswer(record.observed ?? '')) {
    problems.push(
      `${label(record)} has no observation in its field observed. Rule REC-05.`,
    )
  }

  return problems
}

const staleProblems = (
  record: AttestRecord,
  due: Due,
  context: RecordContext,
): string[] => {
  assert(record.rule === due.rule)
  assert(record.place === due.place)

  const problems: string[] = []
  const hash = record.hash ?? ''
  const date = record.date ?? ''

  if (hash.length > 0 && hash !== due.hash) {
    problems.push(
      `${label(record)} has the hash ${hash}, and the place has the hash ${due.hash}. The place changed after the signature. Rule REC-03.`,
    )
  }

  if (due.expires && isCalendarDay(date)) {
    const age = ageInDays(date, context.today)

    if (age > context.days) {
      problems.push(
        `${label(record)} is ${age} days old, and attestation.days gives ${context.days} days. Rule REC-03.`,
      )
    }
  }

  return problems
}

const dueProblems = (
  due: Due,
  records: AttestRecord[],
  context: RecordContext,
): string[] => {
  assert(due.hash.length > 0)
  assert(due.place.length > 0)

  const matches = records.filter(
    (one) => one.rule === due.rule && one.place === due.place,
  )
  const record = matches[0]

  if (record === undefined) {
    return [
      `${due.rule} has no record for ${due.place}. Sign one with the hash ${due.hash}. Rule REC-02.`,
    ]
  }

  if (matches.length > 1) {
    return [
      `${due.rule} has ${matches.length} records for ${due.place}. Keep the one record of the last check. Rule REC-02.`,
    ]
  }

  return [
    ...fieldProblems(record),
    ...shapeProblems(record, context),
    ...signerProblems(record, context),
    ...contentProblems(record, context),
    ...staleProblems(record, due, context),
  ]
}

export const recordProblems = (
  records: AttestRecord[],
  dues: Due[],
  context: RecordContext,
): string[] => {
  assert(Array.isArray(records))
  assert(context.days > 0)
  assert(ISO_DATE.test(context.today))

  const orphans = records.filter(
    (record) =>
      !dues.some(
        (due) => due.rule === record.rule && due.place === record.place,
      ),
  )
  const problems = [
    ...dues.flatMap((due) => dueProblems(due, records, context)),
    ...orphans.map(
      (record) =>
        `${label(record)} matches no rule and place that a record is due for. Delete it, or correct its rule and place. Rule REC-02.`,
    ),
  ]

  assert(problems.length >= orphans.length)

  return problems
}
