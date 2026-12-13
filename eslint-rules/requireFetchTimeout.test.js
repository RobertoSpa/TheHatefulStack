import requireFetchTimeout from './requireFetchTimeout.js'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'

const linter = new Linter({ configType: 'flat' })
const config = [
  {
    plugins: {
      resilient: { rules: { 'require-fetch-timeout': requireFetchTimeout } },
    },
    rules: { 'resilient/require-fetch-timeout': 'error' },
  },
]

describe('require-fetch-timeout', () => {
  it.each([
    ['a fetch with no options', 'fetch("/a")'],
    ['a fetch with no signal', 'fetch("/a", { method: "GET" })'],
    [
      'a fetch with a signal that is not a timeout',
      'globalThis.fetch("/a", { signal: controller.signal })',
    ],
    [
      'a fetchLike with no signal',
      'fetchLike("/a", { method: "GET", body: null })',
    ],
    [
      'a fetch with options from a variable',
      'const init = {}; fetch("/a", init)',
    ],
  ])('refuses %s', (_name, code) => {
    expect(
      linter.verify(code, config).map((message) => message.ruleId),
    ).toStrictEqual(['resilient/require-fetch-timeout'])
  })

  it.each([
    [
      'a fetchLike with a timeout signal',
      'fetchLike("/a", { method: "GET", signal: AbortSignal.timeout(5000) })',
    ],
    [
      'a fetch that passes on the options of its own parameter',
      'const send = (path, init) => globalThis.fetch(path, init)',
    ],
    ['a call of a different function', 'refetch("/a")'],
    ['a fetch method of a different object', 'cache.fetch("key")'],
  ])('passes %s', (_name, code) => {
    expect(linter.verify(code, config)).toStrictEqual([])
  })
})
