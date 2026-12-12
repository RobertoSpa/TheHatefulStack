import { baselinePathOf } from './baselines.ts'
import { describe, expect, it } from 'vitest'

describe('baselinePathOf', () => {
  it.each([
    ['the root route', '/', 'e2e/__screenshots__/visual.e2e.ts/index.png'],
    [
      'a route of one segment',
      '/about',
      'e2e/__screenshots__/visual.e2e.ts/about.png',
    ],
    [
      'a route of two segments',
      '/a/b',
      'e2e/__screenshots__/visual.e2e.ts/a/b.png',
    ],
    [
      'a route with a dash',
      '/a-b',
      'e2e/__screenshots__/visual.e2e.ts/a-b.png',
    ],
  ])('names the baseline of %s', (_, path, baseline) => {
    expect(baselinePathOf(path)).toBe(baseline)
  })

  it('refuses a route path with a parameter', () => {
    expect(() => baselinePathOf('/users/:id')).toThrow(
      '/users/:id is not a literal route path',
    )
  })
})
