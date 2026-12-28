import assert from 'node:assert'
import { parse, stringify } from 'yaml'

type GoldenContent = '' | GoldenEntry[] | null
type GoldenEntry = string | { [key: string]: GoldenEntry[] | string }

const LINES_MAX = 100_000

export const goldenFileOf = (directory: string, route: string): string => {
  assert(directory.length > 0)
  assert(route.startsWith('/'))

  return `${directory}/${route.replaceAll('/', '_')}.yaml`
}

// The schema failsafe reads each value as text, so 2026 and "2026" are the same name.
const linesOf = (text: string): string[] => {
  const content = parse(text, {
    schema: 'failsafe',
    strict: true,
  }) as GoldenContent

  if (content === null || content === '') {
    return []
  }

  assert(Array.isArray(content), 'a golden file holds one YAML list')

  if (content.length === 0) {
    return []
  }

  // The indent stays, because it gives the parent of the line.
  const lines = stringify(content, {
    defaultStringType: 'PLAIN',
    indentSeq: false,
    lineWidth: 0,
    schema: 'failsafe',
  })
    .trimEnd()
    .split('\n')

  assert(lines.length <= LINES_MAX)

  return lines
}

// shortcut: a text that changes on each load never matches, support patterns when a route shows such a text.
export const goldenDifference = (
  golden: string,
  observed: string,
): string | undefined => {
  const expected = linesOf(golden)
  const actual = linesOf(observed)
  const count = Math.max(expected.length, actual.length)

  for (let index = 0; index < count; index += 1) {
    const want = expected[index]
    const got = actual[index]

    if (want !== got) {
      const wanted = want === undefined ? 'absent' : `"${want}"`
      const given = got === undefined ? 'no line' : `"${got}"`

      return `line ${index + 1} of the golden file is ${wanted}, and the page gives ${given}`
    }
  }

  assert(expected.length === actual.length)

  return undefined
}
