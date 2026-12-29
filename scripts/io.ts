import assert from 'node:assert'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { parse as parseYaml } from 'yaml'

export type Execution = { output: string; status: number; stdout: string }

const OUTPUT_BYTES_MAX = 67_108_864
const TAIL_LINES = 20
const MISSING_TOOL_STATUS = 127
const REQUEST_TIMEOUT_MS = 30_000

// A request with no HTTP answer, such as a timeout, has the status 1.
export const requestText = async (url: string): Promise<Execution> => {
  assert(url.startsWith('https://'))

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const text = await response.text()

    return response.ok
      ? { output: text, status: 0, stdout: text }
      : {
          output: `HTTP ${response.status}`,
          status: response.status,
          stdout: '',
        }
  } catch (error) {
    assert(error instanceof Error)

    const cause = error.cause instanceof Error ? `, ${error.cause.message}` : ''

    return { output: `${error.message}${cause}`, status: 1, stdout: '' }
  }
}

export const readText = (path: string): string => {
  assert(path.length > 0)

  const text = readFileSync(path, 'utf8')

  assert(typeof text === 'string')

  return text
}

// A file with only comments parses as null. The caller decides what null means.
export const readYaml = <T>(path: string): T => {
  assert(path.endsWith('.yaml') || path.endsWith('.yml'))

  const value = parseYaml(readText(path), { strict: true }) as T

  assert(value !== undefined)

  return value
}

// A tool report that does not parse is an operating error, so the caller gets undefined.
export const parseJson = <T>(text: string): T | undefined => {
  assert(typeof text === 'string')

  try {
    return JSON.parse(text) as T
  } catch (error) {
    assert(error instanceof SyntaxError)

    return undefined
  }
}

export const exists = (path: string): boolean => {
  assert(path.length > 0)

  const found = existsSync(path)

  assert(typeof found === 'boolean')

  return found
}

// The folders of a path, in alphabetical sequence. A missing path has none.
export const folders = (path: string): string[] => {
  assert(path.length > 0)

  if (!existsSync(path)) {
    return []
  }

  const entries = readdirSync(path, { withFileTypes: true })

  assert(entries.length <= 10_000)

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted()
}

export const today = (): string => {
  const date = new Date().toISOString().slice(0, 10)

  assert(date.length === 10)
  assert(date.startsWith('20'))

  return date
}

export const execute = (command: string, args: string[]): Execution => {
  assert(command.length > 0)
  assert(Array.isArray(args))

  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: OUTPUT_BYTES_MAX,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  if (result.error !== undefined) {
    return {
      output: `${command}: ${result.error.message}. Run: mise install`,
      status: MISSING_TOOL_STATUS,
      stdout: '',
    }
  }

  assert(result.status !== null, `${command} ended by a signal`)

  return {
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
    stdout: result.stdout,
  }
}

export const tail = (output: string): string[] => {
  assert(typeof output === 'string')

  const lines = output.split('\n').filter((line) => line.trim().length > 0)

  assert(lines.length >= 0)

  return lines.slice(-TAIL_LINES)
}
