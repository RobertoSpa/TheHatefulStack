import { isIdentifier, type RuleSource } from './rules.ts'
import assert from 'node:assert'

export type CheckWorld = {
  eslintRules: Set<string>
  scripts: Set<string>
  tracked: string[]
}
type NamedCheck = { kind: 'eslint' | 'path' | 'script'; name: string }

const RULE_PARTS = /^- \*\*([A-Z]+-\d{2}) \(([^)]+)\)\.\*\* (.*)$/u
const FIELD_SEPARATOR = ', '
const LAYER_INDEX = 1
const PROVEN = 'proven'
const TEST_FIELD = 'Test: '
const CODE_SPAN = /`([^`]+)`/gu
const SCRIPT_PREFIX = 'pnpm '
const RUN_COMMAND = 'run'
const FLAG_PREFIX = '-'
const PNPM_COMMANDS = new Set(['add', 'audit', 'dlx', 'exec', 'install', 'why'])
const GLOB = '*'
const PATH_SEPARATOR = '/'
const HIDDEN_PREFIX = '.'
const ROOT_FILE = /^[\w.-]+\.(?:html|js|json|md|ts|yaml|yml)$/u
const LINES_MAX = 100_000

const pathsOf = (tracked: string[]): Set<string> => {
  assert(tracked.length <= LINES_MAX)

  const paths = new Set<string>()

  for (const file of tracked) {
    const segments = file.split(PATH_SEPARATOR)

    paths.add(file)

    for (let count = 1; count < segments.length; count += 1) {
      paths.add(`${segments.slice(0, count).join(PATH_SEPARATOR)}/`)
    }
  }

  assert(paths.size >= tracked.length)

  return paths
}

const prefixesOf = (names: Set<string>, last: boolean): Set<string> => {
  assert(names.size <= LINES_MAX)
  assert(typeof last === 'boolean')

  const prefixes = new Set<string>()

  for (const name of names) {
    const slash = last
      ? name.lastIndexOf(PATH_SEPARATOR)
      : name.indexOf(PATH_SEPARATOR)

    if (slash > 0) {
      prefixes.add(name.slice(0, slash))
    }
  }

  assert(prefixes.size <= LINES_MAX)

  return prefixes
}

const rootFileOf = (token: string): NamedCheck | undefined => {
  assert(!token.includes(PATH_SEPARATOR))

  if (token.startsWith(HIDDEN_PREFIX)) {
    return undefined
  }

  return ROOT_FILE.test(token) ? { kind: 'path', name: token } : undefined
}

const scriptCheckOf = (token: string): NamedCheck | undefined => {
  assert(token.startsWith(SCRIPT_PREFIX))

  const words = token.split(' ').slice(1)
  const name = words[0] === RUN_COMMAND ? words[1] : words[0]

  if (name === undefined || name.startsWith(FLAG_PREFIX)) {
    return undefined
  }

  return PNPM_COMMANDS.has(name) ? undefined : { kind: 'script', name }
}

// shortcut: a slash name is a path only under a tracked folder, else an ESLint rule of a known plugin.
const namedCheckOf = (
  token: string,
  roots: Set<string>,
  plugins: Set<string>,
): NamedCheck | undefined => {
  assert(token.length > 0)

  if (token.startsWith(SCRIPT_PREFIX)) {
    return scriptCheckOf(token)
  }

  if (token.includes(GLOB)) {
    return undefined
  }

  const slash = token.indexOf(PATH_SEPARATOR)

  if (slash < 0) {
    return rootFileOf(token)
  }

  if (roots.has(token.slice(0, slash))) {
    return { kind: 'path', name: token }
  }

  const plugin = token.slice(0, token.lastIndexOf(PATH_SEPARATOR))

  return plugins.has(plugin) ? { kind: 'eslint', name: token } : undefined
}

const checkExists = (
  check: NamedCheck,
  world: CheckWorld,
  paths: Set<string>,
): boolean => {
  assert(check.name.length > 0)

  if (check.kind === 'path') {
    return paths.has(check.name) || paths.has(`${check.name}/`)
  }

  if (check.kind === 'script') {
    return world.scripts.has(check.name)
  }

  assert(check.kind === 'eslint')

  return world.eslintRules.has(check.name)
}

const lackText = (check: NamedCheck): string => {
  assert(check.name.length > 0)

  if (check.kind === 'script') {
    return `package.json has no script ${check.name}`
  }

  if (check.kind === 'eslint') {
    return 'no block of eslint.config.js turns that ESLint rule on'
  }

  assert(check.kind === 'path')

  return 'no tracked file or folder has that path'
}

const provenTestOf = (line: string): [string, string] | undefined => {
  const parts = RULE_PARTS.exec(line)

  if (parts === null) {
    return undefined
  }

  const layer = (parts[2] ?? '').split(FIELD_SEPARATOR)[LAYER_INDEX]
  const body = parts[3] ?? ''
  const testAt = body.lastIndexOf(TEST_FIELD)

  if (layer !== PROVEN) {
    return undefined
  }

  const test = testAt < 0 ? '' : body.slice(testAt + TEST_FIELD.length)

  return [parts[1] ?? '', test]
}

const ruleProblems = (
  id: string,
  test: string,
  world: CheckWorld,
  known: { paths: Set<string>; plugins: Set<string>; roots: Set<string> },
): string[] => {
  assert(id.length > 0)

  const checks = [...test.matchAll(CODE_SPAN)].flatMap(
    (match) => namedCheckOf(match[1] ?? '', known.roots, known.plugins) ?? [],
  )

  if (checks.length === 0) {
    return [
      `${id} names no package script, no tracked path, and no ESLint rule in its Test field.`,
    ]
  }

  return checks
    .filter((check) => !checkExists(check, world, known.paths))
    .map(
      (check) =>
        `${id} names ${check.kind === 'script' ? SCRIPT_PREFIX : ''}${check.name} in its Test field, and ${lackText(check)}.`,
    )
}

export const missingCheckProblems = (
  sources: RuleSource[],
  world: CheckWorld,
  rule: string,
): string[] => {
  assert(sources.length > 0)
  assert(isIdentifier(rule))

  const paths = pathsOf(world.tracked)
  const known = {
    paths,
    plugins: prefixesOf(world.eslintRules, true),
    roots: prefixesOf(paths, false),
  }
  const lines = sources.flatMap((source) => source.text.split('\n'))

  assert(lines.length <= LINES_MAX)

  const problems = lines.flatMap((line) => {
    const proven = provenTestOf(line)

    if (proven === undefined) {
      return []
    }

    const [id, test] = proven

    return ruleProblems(id, test, world, known).map(
      (problem) => `${problem} Rule ${rule}.`,
    )
  })

  assert(problems.length <= LINES_MAX)

  return problems
}
