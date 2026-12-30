import { POLICY_PATHS } from './policies.ts'
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const ROOT = dirname(import.meta.dirname)
const NAMES = Object.keys(POLICY_PATHS)
const FIRST = NAMES.slice(0, 1).join('')

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { force: true, recursive: true })
  }
})

// A clean environment keeps the GIT_DIR of a git hook away from the real repo.
const run = (cwd: string, command: string, args: string[]) => {
  const { status, stderr, stdout } = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { HOME: cwd, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` },
  })

  return { output: `${stdout}${stderr}`, status }
}

const git = (cwd: string, args: string[]): string => {
  const result = run(cwd, 'git', args)

  expect(result).toMatchObject({ status: 0 })

  return result.output
}

// A clone of this repository with each file of the working tree in one commit.
const cloneOf = (): string => {
  const clone = mkdtempSync(join(tmpdir(), 'remove-pipeline-'))
  const files = git(ROOT, [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
  ])
    .trim()
    .split('\n')
    .filter((path) => existsSync(join(ROOT, path)))

  folders.push(clone)

  for (const path of files) {
    cpSync(join(ROOT, path), join(clone, path))
  }

  symlinkSync(join(ROOT, 'node_modules'), join(clone, 'node_modules'))
  appendFileSync(join(clone, '.gitignore'), 'node_modules\n')
  git(clone, ['init', '--quiet', '--initial-branch=main'])
  git(clone, ['config', 'user.email', 'gate@example.com'])
  git(clone, ['config', 'user.name', 'gate'])
  git(clone, ['config', 'commit.gpgsign', 'false'])
  git(clone, ['add', '--all'])
  git(clone, ['commit', '--quiet', '--message', 'first'])

  return clone
}

const remove = (clone: string, ...args: string[]) =>
  run(clone, process.execPath, ['scripts/removePipeline.ts', ...args])

describe('pnpm pipeline:remove', { timeout: 30_000 }, () => {
  it.each([
    ['a name that is not a pipeline', ['no-such-pipeline']],
    ['a name that each object has', ['constructor']],
    ['no name', []],
    ['two names', [FIRST, 'timing']],
    ['an unknown flag', [FIRST, '--dryrun']],
  ])('prints each pipeline name and removes nothing for %s', (_, args) => {
    const clone = cloneOf()
    const { output, status } = remove(clone, ...args)

    expect(status).toBe(1)
    expect(output).toContain(`The pipelines are: ${NAMES.join(', ')}`)
    expect(git(clone, ['status', '--porcelain'])).toBe('')
  })

  it('refuses to remove the last pipeline, because the shared scripts read one', () => {
    const clone = cloneOf()

    writeFileSync(
      join(clone, 'scripts/policies.ts'),
      `export const POLICY_PATHS = { ${FIRST}: '${FIRST}/policy.yaml' }\n`,
    )
    git(clone, ['commit', '--quiet', '--all', '--message', 'second'])

    const { output, status } = remove(clone, FIRST)

    expect(status).toBe(1)
    expect(output).toContain(`${FIRST} is the last pipeline`)
    expect(git(clone, ['status', '--porcelain'])).toBe('')
  })
})

// The last pipeline stays, so a project with one pipeline has nothing to remove.
describe.runIf(NAMES.length > 1)('a removal', { timeout: 30_000 }, () => {
  it.each(NAMES)(
    'lists each file and each line of %s in a dry run, and changes no file',
    (name) => {
      const clone = cloneOf()
      const { output, status } = remove(clone, name, '--dry-run')

      expect(output).toContain(`delete ${name}/policy.yaml\n`)
      expect(output).toContain(
        `edit scripts/policies.ts\n  -   ${name}: '${name}/policy.yaml',\n`,
      )
      expect(output).toContain(`-     "${name}": "node scripts/`)
      expect(status).toBe(0)
      expect(git(clone, ['status', '--porcelain'])).toBe('')
    },
  )

  it('refuses to remove a pipeline while a change has no commit', () => {
    const clone = cloneOf()

    appendFileSync(join(clone, 'README.md'), 'my work\n')

    const { output, status } = remove(clone, FIRST)

    expect(status).toBe(1)
    expect(output).toContain('Commit each change first')
    expect(git(clone, ['status', '--porcelain'])).toBe(' M README.md\n')
  })

  it('refuses to delete a file that git ignores, and names it', () => {
    const clone = cloneOf()
    const path = `${FIRST}/notes.local`

    appendFileSync(join(clone, '.gitignore'), '*.local\n')
    git(clone, ['commit', '--quiet', '--all', '--message', 'second'])
    appendFileSync(join(clone, path), 'my notes\n')

    const { output, status } = remove(clone, FIRST)

    expect(status).toBe(1)
    expect(output).toContain(`!! ${path}`)
    expect(existsSync(join(clone, path))).toBe(true)
  })

  it('names the path and changes nothing when the table names a path that is gone', () => {
    const clone = cloneOf()

    git(clone, ['mv', `scripts/${FIRST}`, 'scripts/renamed'])
    git(clone, ['commit', '--quiet', '--message', 'second'])

    const { output, status } = remove(clone, FIRST)

    expect(status).toBe(1)
    expect(output).toContain(`scripts/${FIRST} is not there`)
    expect(git(clone, ['status', '--porcelain'])).toBe('')
  })
})
