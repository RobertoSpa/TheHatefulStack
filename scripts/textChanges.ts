import { exists, readText } from './io.ts'
import assert from 'node:assert'

// The lines of one text that the other text does not hold, with each repeat.
const linesLeft = (text: string, other: string): string[] => {
  const counts = new Map<string, number>()

  for (const line of other.split('\n')) {
    counts.set(line, (counts.get(line) ?? 0) + 1)
  }

  return text.split('\n').filter((line) => {
    const count = counts.get(line) ?? 0

    counts.set(line, count - 1)

    return count <= 0 && line.length > 0
  })
}

// The lines that leave the file with - and the lines that the new text adds with +.
export const changeLines = (path: string, text: string): string[] => {
  assert(path.length > 0)

  const before = exists(path) ? readText(path) : ''

  assert(before !== text)

  return [
    `${before.length > 0 ? 'edit' : 'make'} ${path}`,
    ...linesLeft(before, text).map((line) => `  - ${line}`),
    ...linesLeft(text, before).map((line) => `  + ${line}`),
  ]
}
