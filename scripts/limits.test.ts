import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'limits.ts')
const CONFIG = join(import.meta.dirname, '../.qlty/qlty.toml')
const HINT =
  '       Do: Divide each function above. The limits are in .qlty/qlty.toml and scripts/limits.ts.'

type Run = { lines: string[]; status: null | number }

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

const repoWith = (files: Record<string, string>): string => {
  const repo = mkdtempSync(join(tmpdir(), 'limits-'))

  folders.push(repo)
  // qlty needs the shape of a git folder. No git command runs, so a git hook cannot leak its GIT_DIR.
  mkdirSync(join(repo, '.git/refs'), { recursive: true })
  mkdirSync(join(repo, '.git/objects'))
  writeFileSync(join(repo, '.git/HEAD'), 'ref: refs/heads/main\n')
  mkdirSync(join(repo, '.qlty'))
  cpSync(CONFIG, join(repo, '.qlty/qlty.toml'))

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), text)
  }

  return repo
}

// With no environment, the script gets the PATH of the test run, which holds the pinned qlty.
const limits = (repo: string, environment?: { PATH: string }): Run => {
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: repo,
    encoding: 'utf8',
    env: environment,
  })

  return {
    lines: result.stdout.trimEnd().split('\n'),
    status: result.status,
  }
}

const withParameters = (count: number): string =>
  `export function shape(${Array.from({ length: count }, (_, index) => `p${index}: number`).join(', ')}) {\n  return p0\n}\n`

const withLines = (count: number): string =>
  `export function shape() {\n${'  console.log(1)\n'.repeat(count - 2)}}\n`

const withNesting = (depth: number): string =>
  `export function shape(a: number) {\n${'if (a) {\n'.repeat(depth)}a++\n${'}\n'.repeat(depth)}}\n`

// Each method call adds 1 to the cyclomatic complexity, and so does the function itself.
const withCalls = (count: number): string =>
  `export function shape(a: number[]) {\n${'a.map((one) => one)\n'.repeat(count)}}\n`

// A nested if adds its depth to the cognitive complexity, so 5 pairs give 15.
const withPairs = (pairs: number, single: number): string =>
  `export function shape(a: number) {\n${'if (a) {\nif (a) { a++ }\n}\n'.repeat(pairs)}${'if (a) { a++ }\n'.repeat(single)}}\n`

describe('limits', { timeout: 30_000 }, () => {
  it('accepts a function at each limit', () => {
    const run = limits(
      repoWith({
        'calls.ts': withCalls(14),
        'lines.ts': withLines(70),
        'nesting.ts': withNesting(4),
        'pairs.ts': withPairs(5, 0),
        'parameters.ts': withParameters(5),
      }),
    )

    expect(run.lines).toStrictEqual(['go    limits'])
    expect(run.status).toBe(0)
  })

  it('refuses a function one step after each limit and names it', () => {
    const run = limits(
      repoWith({
        'calls.ts': withCalls(15),
        'lines.ts': withLines(71),
        'nesting.ts': withNesting(5),
        'pairs.ts': withPairs(5, 1),
        'parameters.ts': withParameters(6),
      }),
    )

    expect(run.lines.at(0)).toBe('no-go limits')
    expect(run.lines.slice(1, -1).toSorted()).toStrictEqual([
      '       calls.ts shape: a cyclomatic complexity of 16. The limit is 15',
      '       lines.ts shape: 71 lines. The limit is 70',
      '       nesting.ts:6 Deeply nested control flow (level = 5)',
      '       pairs.ts:1 Function with high complexity (count = 16): shape',
      '       parameters.ts:1 Function with many parameters (count = 6): shape',
    ])
    expect(run.lines.at(-1)).toBe(HINT)
    expect(run.status).toBe(1)
  })

  it('accepts a folder whose functions break a limit only as a sum', () => {
    const run = limits(
      repoWith({ 'src/one.ts': withLines(40), 'src/two.ts': withLines(40) }),
    )

    expect(run.lines).toStrictEqual(['go    limits'])
  })

  it('refuses a long function in a test file and in a Python file', () => {
    const run = limits(
      repoWith({
        'hook.py': `def shape():\n${'    print(1)\n'.repeat(70)}`,
        'shape.test.ts': withLines(71),
      }),
    )

    expect(run.lines.slice(1, -1).toSorted()).toStrictEqual([
      '       hook.py shape: 71 lines. The limit is 70',
      '       shape.test.ts shape: 71 lines. The limit is 70',
    ])
  })

  it('refuses a repository where qlty measures no function', () => {
    const run = limits(repoWith({}))

    expect(run.lines).toStrictEqual([
      'no-go limits',
      '       qlty metrics measured no function',
    ])
    expect(run.status).toBe(1)
  })

  it('refuses a run with a broken configuration and prints its cause', () => {
    const repo = repoWith({ 'shape.ts': withLines(3) })

    writeFileSync(join(repo, '.qlty/qlty.toml'), 'bad = [')

    const run = limits(repo)

    expect(run.lines).toContain('       qlty smells failed with the status 99')
    expect(run.lines.join('\n')).toContain('TOML parse error')
    expect(run.status).toBe(1)
  })

  it('names the install command when qlty is missing', () => {
    const repo = repoWith({ 'shape.ts': withLines(3) })

    const run = limits(repo, { PATH: join(repo, 'bin') })

    expect(run.lines.join('\n')).toContain('Run: mise install')
    expect(run.status).toBe(1)
  })
})
