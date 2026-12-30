import { trackedFiles } from './git.ts'
import { execute, exists, readText } from './io.ts'
import {
  type Edit,
  type Edits,
  type Move,
  PIPELINE_FILES,
  type PipelineFiles,
  SHARED_FILES,
  SHARED_PACKAGES,
  SHARED_TOOLS,
} from './pipelineFiles.ts'
import { POLICY_PATHS } from './policies.ts'
import { changeLines } from './textChanges.ts'
import assert from 'node:assert'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

type Plan = {
  deletes: string[]
  packages: string[]
  problems: string[]
  // The edits that find no text, after an earlier removal.
  skips: string[]
  stays: string[]
  // The new text of each file that the removal edits or makes.
  texts: Map<string, string>
}

const NAMES = Object.keys(POLICY_PATHS)
const DRY_RUN = '--dry-run'
const USAGE = `usage: pnpm pipeline:remove <name> [${DRY_RUN}]. The pipelines are: ${NAMES.join(', ')}`
const CODE_FILE = /\.(?:js|mjs|ts|tsx)$/u
const RULES_FOLDER = 'docs/agents/'
const CITATION = / Rule [A-Z]+-\d{2}\./gu
const PROBLEM_CHARS = 60
// The two letters and the space in front of a path in git status --porcelain.
const STATUS_CHARS = 3

// An earlier removal can delete a text that this removal also edits.
const isWhole = Object.values(SHARED_FILES)
  .flat()
  .every((name) => NAMES.includes(name))

const isUnder = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`)

const escaped = (text: string): string =>
  text.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`)

// The items whose last reader is this pipeline.
const freedOf = (table: Record<string, string[]>, name: string): string[] => {
  assert(NAMES.includes(name))

  const left = NAMES.filter((one) => one !== name)

  assert(left.length === NAMES.length - 1)

  return Object.entries(table)
    .filter(([, readers]) => readers.includes(name))
    .filter(([, readers]) => !readers.some((reader) => left.includes(reader)))
    .map(([item]) => item)
}

// The shared files that stay, each one with the pipelines that read it.
const staysOf = (name: string, freed: string[]): string[] =>
  Object.entries(SHARED_FILES)
    .filter(([path, readers]) => readers.includes(name) && exists(path))
    .filter(([path]) => !freed.includes(path))
    .map(([path, readers]) => {
      const left = readers.filter((one) => one !== name && NAMES.includes(one))

      assert(left.length > 0)

      return `${path}, for ${left.join(', ')}`
    })

// The lines that point at the rule file of the pipeline. A shared rule file stays.
const ruleFileEdits = (word: string): Edits => {
  const path = `${RULES_FOLDER}${word}.md`

  assert(exists(path))

  if (Object.hasOwn(SHARED_FILES, path)) {
    return {}
  }

  const bullet = new RegExp(`^- \`${escaped(path)}\` .*\\n`, 'gmu')
  const rules = trackedFiles().filter((one) => one.startsWith(RULES_FOLDER))

  return {
    ...Object.fromEntries(rules.map((one) => [one, [bullet]])),
    // Prettier writes a short list on one line.
    'scripts/rules.ts': [new RegExp(`\\s*'${escaped(path)}',?`, 'gu')],
  }
}

// The lines that have the same shape for each pipeline.
const namedEdits = (name: string, word: string): Edits => {
  assert(/^[a-z\d]+$/u.test(name))
  assert(/^[a-z]+$/u.test(word))

  const title = `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`
  const packages = freedOf(SHARED_PACKAGES, name).map(escaped)
  const tools = freedOf(SHARED_TOOLS, name).map(escaped)
  const step = new RegExp(`^ {2}'[^']*\\bpnpm ${name}\\b.*\\n`, 'gmu')

  return {
    '.github/workflows/ci.yml': [new RegExp(`^ {10}- ${name}\\n`, 'mu')],
    'CLAUDE.md': [
      new RegExp(`^\\| \`pnpm ${name}[:\`].*\\n`, 'gmu'),
      new RegExp(`^### ${title} pipeline\\n(?:(?!#).*\\n)*`, 'mu'),
    ],
    'docs/agents/sources.md': [
      new RegExp(
        `^## The ${word} rules\\n[\\s\\S]*?(?=^## |(?![\\s\\S]))`,
        'mu',
      ),
    ],
    'mise.toml': tools.map((one) => new RegExp(`^"${one}" = .*\\n`, 'mu')),
    'package.json': [
      new RegExp(`^ {4}"${name}(?::[a-z]+)?": "node .*\\n`, 'gmu'),
      ...packages.map((one) => new RegExp(`^ {4}"${one}": .*\\n`, 'mu')),
    ],
    'scripts/pipelineFiles.ts': [
      new RegExp(`^ {4}${name}: \\{\\n[\\s\\S]*?^ {4}\\},\\n`, 'mu'),
    ],
    'scripts/policies.test.ts': [
      new RegExp(`\\s*\\['${name}/policy\\.yaml', '[A-Z]+-\\d{2}'\\],?`, 'u'),
    ],
    'scripts/policies.ts': [
      new RegExp(`^ {2}(?:${name}|'${name}/policy\\.yaml'): .*\\n`, 'gmu'),
    ],
    'scripts/prepr.test.ts': [step],
    'scripts/prepr.ts': [step],
    'security/dependencies.yaml': packages.map(
      (one) => new RegExp(`^- name: '?${one}'?\\n(?: .*\\n)*`, 'mu'),
    ),
  }
}

const editedText = (text: string, edit: Edit): string => {
  const [before, after] = Array.isArray(edit) ? edit : [edit, '']

  return typeof before === 'string'
    ? text.replaceAll(before, () => after)
    : text.replace(before, () => after)
}

// Puts each edit into the texts, and names the edits that find no text. A deleted file takes none.
const applyEdits = (
  edits: Edits,
  deletes: string[],
  texts: Map<string, string>,
): string[] => {
  assert(Array.isArray(deletes))

  const missed: string[] = []
  const paths = Object.keys(edits).filter(
    (path) => !deletes.includes(path) && exists(path),
  )

  for (const path of paths) {
    const before = texts.get(path) ?? readText(path)
    let text = before

    for (const edit of edits[path] ?? []) {
      const changed = editedText(text, edit)

      if (changed === text) {
        missed.push(
          `${path} does not hold ${String(edit).slice(0, PROBLEM_CHARS)}`,
        )
      }

      text = changed
    }

    if (text !== before) {
      texts.set(path, text)
    }
  }

  return missed
}

// The text of the new file, with no first comment and no citation of a rule that leaves.
const movedText = ({ from, header, key }: Move): string => {
  const lines = readText(from).split('\n')
  const first = lines.findIndex((line) =>
    key === undefined ? !line.startsWith('#') : line === `${key}:`,
  )

  assert(first >= 0, `${from} has no key ${String(key)}`)

  const next = lines.findIndex(
    (line, index) => key !== undefined && index > first && /^\S/u.test(line),
  )
  // The comment above the next key is not a part of this key.
  const body = lines.slice(first, next === -1 ? lines.length : next)

  return `${header}${body.join('\n').trim().replaceAll(CITATION, '')}\n`
}

const planOf = (name: string, files: PipelineFiles): Plan => {
  assert(files.paths.includes(name))

  const freed = freedOf(SHARED_FILES, name)
  const deletes = trackedFiles().filter((path) =>
    [...files.paths, ...freed].some((folder) => isUnder(path, folder)),
  )
  const texts = new Map(
    files.moves.map((move): [string, string] => [move.to, movedText(move)]),
  )
  const missed = applyEdits(files.edits, deletes, texts)

  // A file can hold no line of these two kinds, so a miss is not a problem.
  applyEdits(namedEdits(name, files.word), deletes, texts)
  applyEdits(ruleFileEdits(files.word), deletes, texts)

  return {
    deletes,
    packages: freedOf(SHARED_PACKAGES, name),
    problems: [
      ...files.paths
        .filter((path) => !exists(path))
        .map((path) => `${path} is not there`),
      ...(isWhole ? missed : []),
    ],
    skips: isWhole ? [] : missed,
    stays: staysOf(name, freed),
    texts,
  }
}

const printPlan = ({ deletes, skips, stays, texts }: Plan): void => {
  const lines = [
    ...deletes.map((path) => `delete ${path}`),
    ...[...texts].flatMap(([path, text]) => changeLines(path, text)),
    ...skips.map((line) => `skip ${line}`),
    ...stays.map((line) => `keep ${line}`),
  ]

  assert(lines.length > 0)
  console.log(lines.join('\n'))
}

const runGit = (args: string[]): string => {
  assert(args.length > 0)

  const { output, status } = execute('git', args)

  assert(status === 0, `git ${String(args[0])} failed: ${output}`)

  return output.trimEnd()
}

// The tool prints its own lines, so a person sees the cause of a failure.
const runTool = (args: string[]): boolean => {
  assert(args.length > 0)

  return spawnSync('pnpm', args, { stdio: 'inherit' }).status === 0
}

const runTools = (steps: string[][]): boolean => {
  assert(steps.length > 0)

  const failed = steps.findIndex((args) => !runTool(args))

  if (failed === -1) {
    return true
  }

  console.log(
    [
      'Do: Correct the cause, then run each command that is left:',
      ...steps.slice(failed).map((args) => `  pnpm ${args.join(' ')}`),
      'Or get the pipeline back: git reset --hard && pnpm install',
    ].join('\n'),
  )

  return false
}

const removeFiles = (plan: Plan): boolean => {
  assert(plan.deletes.length > 0)
  assert(plan.problems.length === 0)

  const made = [...plan.texts.keys()]
  const code = made.filter((path) => CODE_FILE.test(path))

  for (const [path, text] of plan.texts) {
    writeFileSync(path, text)
  }

  // The index too, because a gate reads the list of the tracked files.
  runGit(['rm', '--quiet', '-r', '--', ...plan.deletes])
  runGit(['add', '--intent-to-add', '--', ...made])

  const steps = [
    ['exec', 'eslint', '--fix', ...code],
    ['exec', 'prettier', '--write', '--ignore-unknown', ...made],
  ]

  if (plan.packages.length > 0) {
    steps.unshift(['install', '--no-frozen-lockfile', '--ignore-scripts'])
  }

  return runTools(steps)
}

// Git cannot give back a change with no commit, or a file that it ignores.
const unsafeLines = ({ paths }: PipelineFiles): string[] =>
  runGit(['status', '--porcelain', '--ignored'])
    .split('\n')
    .filter(
      (line) =>
        !line.startsWith('!!') ||
        paths.some((path) => isUnder(line.slice(STATUS_CHARS), path)),
    )
    .filter((line) => line.length > 0)

const isUsage = (argv: string[]): boolean => {
  const [name = '', flag = DRY_RUN] = argv

  return NAMES.includes(name) && flag === DRY_RUN && argv.length <= 2
}

const refuse = (...lines: string[]): number => {
  assert(lines.length > 0)
  console.log(lines.join('\n'))

  return 1
}

const main = (argv: string[]): number => {
  if (!isUsage(argv)) {
    return refuse(USAGE)
  }

  const name = String(argv[0])

  if (NAMES.length === 1) {
    return refuse(
      `${name} is the last pipeline. It stays, because the shared scripts read one pipeline or more.`,
    )
  }

  const files = PIPELINE_FILES[name as keyof typeof PIPELINE_FILES]
  const plan = planOf(name, files)

  if (plan.problems.length > 0) {
    return refuse(
      ...plan.problems,
      'Do: Correct the table in scripts/pipelineFiles.ts.',
    )
  }

  if (argv.includes(DRY_RUN)) {
    printPlan(plan)

    return 0
  }

  const unsafe = unsafeLines(files)

  if (unsafe.length > 0) {
    return refuse(
      'Commit each change first, and move each file that git ignores (!!). This command deletes files.',
      ...unsafe,
    )
  }

  printPlan(plan)

  if (!removeFiles(plan)) {
    return 1
  }

  console.log(`The ${name} pipeline is gone. Do: Run pnpm verify, then commit.`)

  return 0
}

process.exitCode = main(process.argv.slice(2))
