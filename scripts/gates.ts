import assert from 'node:assert'
import { inspect } from 'node:util'

export type Gate<P> = (policy: P) => Outcome | Promise<Outcome>
export type Outcome = { notes: string[]; problems: string[] }
type Failure = { name: string; outcome: Outcome }

// The one runner of each pipeline. `pnpm <pipeline>` and `pnpm <pipeline>:<gate>` call it.
type Gates<P> = Record<string, Gate<P>>

const GATES_MAX = 10

export const report = (name: string, outcome: Outcome): boolean => {
  assert(name.length > 0)
  assert(Array.isArray(outcome.problems))

  const passed = outcome.problems.length === 0
  const lines = [
    ...outcome.notes.map((note) => `note: ${note}`),
    ...outcome.problems,
  ]

  console.log(`${passed ? 'go    ' : 'no-go '}${name}`)

  for (const line of lines) {
    console.log(`       ${line}`)
  }

  return passed
}

// A crash is a failed gate, so the gates after it still run and the last line names it.
const outcomeOf = async <P>(gate: Gate<P>, policy: P): Promise<Outcome> => {
  try {
    return await gate(policy)
  } catch (error) {
    return { notes: [], problems: inspect(error).split('\n') }
  }
}

// The last line holds each name, so a reader of that line alone misses no failed gate.
const reportFailures = (failures: Failure[], gatesCount: number): void => {
  assert(failures.length > 0)
  assert(failures.length <= gatesCount)

  for (const { name, outcome } of failures) {
    report(name, outcome)
  }

  const names = failures.map(({ name }) => name).join(', ')

  console.log(`no-go ${failures.length} of ${gatesCount} gates: ${names}`)
}

export const runGates = async <P extends { gates: string[] }>(
  gates: Gates<P>,
  policy: P,
  argv: string[],
): Promise<number> => {
  assert(Array.isArray(argv))
  assert(Object.keys(gates).length <= GATES_MAX)

  const wanted = argv.length > 0 ? argv : policy.gates
  const failures: Failure[] = []

  assert(wanted.length <= GATES_MAX)

  for (const name of wanted) {
    // hasOwn, so a name that each object has, such as constructor, is not a gate.
    assert(
      Object.hasOwn(gates, name),
      `${name} is not a gate. The gates are: ${Object.keys(gates).join(', ')}`,
    )
  }

  for (const name of wanted) {
    const gate = gates[name]

    assert(gate !== undefined)

    const outcome = await outcomeOf(gate, policy)

    if (outcome.problems.length === 0) {
      report(name, outcome)
    } else {
      console.log(`failed ${name}, reasons at the end`)
      failures.push({ name, outcome })
    }
  }

  assert(failures.length <= wanted.length)

  if (failures.length === 0) {
    return 0
  }

  reportFailures(failures, wanted.length)

  return 1
}
