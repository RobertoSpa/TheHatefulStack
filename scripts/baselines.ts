import assert from 'node:assert'

// The folder that snapshotPathTemplate of playwright.visual.config.ts gives e2e/visual.e2e.ts.
const BASELINE_DIR = 'e2e/__screenshots__/visual.e2e.ts'
const LITERAL_SEGMENT = /^[\w-]+$/u

// One folder for each path segment, so /a/b and /a-b keep apart. No path holds the dot before a state name.
export const baselineNameOf = (path: string, stateName?: string): string[] => {
  assert(path.startsWith('/'))
  assert(path !== '/index', '/index has the same baseline as /')
  assert(
    stateName === undefined || LITERAL_SEGMENT.test(stateName),
    `${stateName} is not a literal state name`,
  )

  const segments = path.split('/').filter((segment) => segment.length > 0)

  assert(
    segments.every((segment) => LITERAL_SEGMENT.test(segment)),
    `${path} is not a literal route path`,
  )

  const ending = stateName === undefined ? '.png' : `.${stateName}.png`
  const name = [
    ...segments.slice(0, -1),
    `${segments.at(-1) ?? 'index'}${ending}`,
  ]

  assert(name.length >= 1)
  assert(name.length === Math.max(segments.length, 1))

  return name
}

export const baselinePathOf = (path: string, stateName?: string): string => {
  const baseline = [BASELINE_DIR, ...baselineNameOf(path, stateName)].join('/')

  assert(baseline.startsWith(`${BASELINE_DIR}/`))
  assert(baseline.endsWith('.png'))

  return baseline
}
