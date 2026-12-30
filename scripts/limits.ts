import { report } from './gates.ts'
import { execute, parseJson, tail } from './io.ts'
import assert from 'node:assert'

type Metrics = {
  stats: Array<{
    cyclomatic: number
    kind: string
    lines: number
    name: string
    path: string
  }>
}

type Smells = {
  runs: Array<{
    results: Array<{
      locations: Array<{
        physicalLocation: {
          artifactLocation: { uri: string }
          region: { startLine: number }
        }
      }>
      message: { text: string }
    }>
  }>
}

// qlty also reports the sum of each folder.
const FUNCTION_KIND = 'COMPONENT_TYPE_FUNCTION'
const LINES_MAX = 70
const CYCLOMATIC_MAX = 15
const HINT =
  'Do: Divide each function above. The limits are in .qlty/qlty.toml and scripts/limits.ts.'

// The report of one qlty command, or the lines that say why there is none.
const reportOf = <T>(command: string, options: string[]): string[] | T => {
  assert(command.length > 0)

  const execution = execute('qlty', [
    command,
    '--all',
    '--quiet',
    '--no-upgrade-check',
    ...options,
  ])

  if (execution.status !== 0) {
    return [
      `qlty ${command} failed with the status ${execution.status}`,
      ...tail(execution.output),
    ]
  }

  return (
    parseJson<T>(execution.stdout) ?? [
      `qlty ${command} printed no JSON`,
      ...tail(execution.output),
    ]
  )
}

const smellLines = ({ runs }: Smells): string[] => {
  assert(runs.length === 1)

  return runs
    .flatMap(({ results }) => results)
    .map(({ locations: [location], message }) => {
      assert(location !== undefined)

      const { artifactLocation, region } = location.physicalLocation

      return `${artifactLocation.uri}:${region.startLine} ${message.text}`
    })
}

const metricLines = (functions: Metrics['stats']): string[] => {
  assert(functions.length > 0)

  return functions.flatMap(({ cyclomatic, lines, name, path }) => {
    assert(Number.isInteger(lines))
    assert(Number.isInteger(cyclomatic))

    return [
      ...(lines > LINES_MAX
        ? [`${path} ${name}: ${lines} lines. The limit is ${LINES_MAX}`]
        : []),
      ...(cyclomatic > CYCLOMATIC_MAX
        ? [
            `${path} ${name}: a cyclomatic complexity of ${cyclomatic}. The limit is ${CYCLOMATIC_MAX}`,
          ]
        : []),
    ]
  })
}

const limitProblems = (): string[] => {
  const smells = reportOf<Smells>('smells', ['--sarif', '--no-duplication'])

  if (Array.isArray(smells)) {
    return smells
  }

  const metrics = reportOf<Metrics>('metrics', ['--functions', '--json'])

  if (Array.isArray(metrics)) {
    return metrics
  }

  const functions = metrics.stats.filter(({ kind }) => kind === FUNCTION_KIND)

  if (functions.length === 0) {
    return ['qlty metrics measured no function']
  }

  const lines = [...smellLines(smells), ...metricLines(functions)]

  return lines.length === 0 ? [] : [...lines, HINT]
}

assert(process.argv.length === 2, 'usage: pnpm limits')
process.env.QLTY_TELEMETRY = 'off'
process.exitCode = report('limits', { notes: [], problems: limitProblems() })
  ? 0
  : 1
