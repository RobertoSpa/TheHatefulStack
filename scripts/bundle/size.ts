import {
  type Deviation,
  liveDeviations,
  readDeviations,
} from '../deviations.ts'
import { type Outcome } from '../gates.ts'
import { mergeBaseOfMain } from '../git.ts'
import { today } from '../io.ts'
import { checkoutProblems } from './base.ts'
import { buildTwice, type Output } from './build.ts'
import {
  countOf,
  groupsOf,
  hashlessName,
  loadedFilesOf,
  type Manifest,
  routeFilesOf,
} from './measure.ts'
import { mapProblems, moduleProblems, originProblems } from './outputChecks.ts'
import { type Count, type Policy, problem, type Sizes } from './shared.ts'
import {
  budgetOf,
  fileLimitProblems,
  growthProblems,
  routeProblems,
  sizeNotesOf,
  totalOf,
} from './sizeChecks.ts'
import { MODULES_FILE } from './viteBuild.ts'
import assert from 'node:assert'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Measurement = {
  groupOf: Record<string, string>
  problems: string[]
  sizes: Sizes
}

const MANIFEST_FILE = '.vite/manifest.json'
const HTML = 'index.html'
const EMPTY_SIZES: Sizes = {
  files: {},
  packages: {},
  routes: {},
  total: { raw: 0, wire: 0 },
}

const shippedNamesOf = (output: Output, policy: Policy): string[] => {
  assert(output.size > 0)

  const { skip_dir: skipDirectory, skip_extensions: skipExtensions } =
    policy.measure
  const names = [...output.keys()]
    .filter((name) => !name.startsWith(`${skipDirectory}/`))
    .filter(
      (name) => !skipExtensions.some((extension) => name.endsWith(extension)),
    )
    .toSorted()

  assert(names.length <= output.size)

  return names
}

type Counted = {
  countOf: Map<string, Count>
  groupOf: Record<string, string>
  hashless: Map<string, string>
  problems: string[]
}

const countFiles = (
  output: Output,
  names: string[],
  policy: Policy,
): Counted => {
  assert(names.length > 0)
  assert(policy.measure.brotli_quality > 0)

  const counted: Counted = {
    countOf: new Map(),
    groupOf: {},
    hashless: new Map(),
    problems: [],
  }

  for (const name of names) {
    const groups = groupsOf(name, policy.files)
    const plain = hashlessName(name)

    if (groups.length !== 1) {
      counted.problems.push(
        problem(
          `${name} matches ${groups.length} groups of files, and it must match 1`,
          `Put the extension of ${name} in one group of files`,
          'BYTE-02',
        ),
      )
      continue
    }

    if (counted.groupOf[plain] !== undefined) {
      counted.problems.push(
        problem(
          `${plain} names two files of the output`,
          `Rename one of the two source files of ${plain}`,
          'BYTE-04',
        ),
      )
      continue
    }

    const [group] = groups

    assert(group !== undefined)

    const fileGroup = policy.files[group]

    assert(fileGroup !== undefined)

    counted.groupOf[plain] = group
    counted.hashless.set(name, plain)
    counted.countOf.set(
      name,
      countOf(
        output.get(name) ?? new Uint8Array(),
        fileGroup.compress,
        policy.measure.brotli_quality,
      ),
    )
  }

  return counted
}

const textsOf = (output: Output, names: string[]): Record<string, string> => {
  assert(names.length <= output.size)

  const decoder = new TextDecoder('utf-8', { fatal: false })

  return Object.fromEntries(
    names.map((name) => [name, decoder.decode(output.get(name))]),
  )
}

const measureOutput = (
  output: Output,
  policy: Policy,
  folder: string,
): Measurement => {
  const names = shippedNamesOf(output, policy)
  const counted = countFiles(output, names, policy)

  // A file with no count cannot go into a budget, so the gate stops here.
  if (counted.problems.length > 0) {
    return { groupOf: {}, problems: counted.problems, sizes: EMPTY_SIZES }
  }

  const manifest = JSON.parse(
    textsOf(output, [MANIFEST_FILE])[MANIFEST_FILE] ?? '',
  ) as Manifest
  const modules = moduleProblems(
    JSON.parse(textsOf(output, [MODULES_FILE])[MODULES_FILE] ?? '') as Record<
      string,
      Record<string, number>
    >,
    folder,
    policy.shake.test_patterns,
  )
  const files = Object.fromEntries(
    [...counted.countOf].map(([name, count]) => [
      counted.hashless.get(name) ?? name,
      count,
    ]),
  )
  const problems = [...counted.problems, ...modules.problems]
  const routes: Sizes['routes'] = {}
  const loaded = new Set(loadedFilesOf(manifest, [HTML]))
  const plain = (name: string) => counted.hashless.get(name) ?? name

  assert(names.length > 0)

  for (const route of policy.routes) {
    const tree = routeFilesOf(manifest, route.page)

    problems.push(...tree.problems)
    routes[route.path] = budgetOf(
      tree.names.map(plain),
      tree.loaded.map(plain),
      files,
    )
  }

  const scripts = names.filter((name) => name.endsWith('.js'))

  problems.push(
    ...scripts
      .filter((name) => !loaded.has(name))
      .map((name) =>
        problem(
          `${name} is in the tree of no route`,
          `Import the code of ${name} from a route, or remove it`,
          'SPLIT-02',
        ),
      ),
    ...mapProblems(textsOf(output, scripts), [...output.keys()]),
    ...originProblems(textsOf(output, [HTML, ...scripts])),
  )

  return {
    groupOf: counted.groupOf,
    problems,
    sizes: { files, packages: modules.packages, routes, total: totalOf(files) },
  }
}

export const measure = (policy: Policy, folder: string): Measurement => {
  const built = buildTwice(policy, folder)

  assert(built.problems.length > 0 || built.output !== undefined)

  if (built.output === undefined || built.problems.length > 0) {
    return { groupOf: {}, problems: built.problems, sizes: EMPTY_SIZES }
  }

  return measureOutput(built.output, policy, folder)
}

const deviationsOf = (policy: Policy): Deviation[] => {
  assert(policy.deviation.file.length > 0)

  const records = liveDeviations(readDeviations(policy.deviation.file), today())

  assert(Array.isArray(records))

  return records
}

type Base = { problems: string[]; sizes?: Sizes }

const baseOf = (policy: Policy, commit: string): Base => {
  assert(commit.length > 0)

  // The module ids of a build are real paths, so the folder must be one too.
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'bundle-base-')))

  try {
    const failed = checkoutProblems(commit, folder)

    if (failed.length > 0) {
      return { problems: failed }
    }

    const { problems, sizes } = measure(policy, folder)

    // The policy of HEAD can refuse an older base, such as for a new route.
    if (sizes.total.wire > 0) {
      return { problems: [], sizes }
    }

    const line = problem(
      `the base commit ${commit} gives no size`,
      'Correct the cause that the lines below give',
      'FAIL-01',
    )

    return { problems: [line, ...problems] }
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
}

const growthOf = (
  policy: Policy,
  sizes: Sizes,
  deviations: Deviation[],
): Outcome => {
  assert(sizes.total.wire > 0)

  const found = mergeBaseOfMain()

  if (found === undefined) {
    return {
      notes: [],
      problems: [
        problem(
          'git has no merge base with main or origin/main to compare with',
          'Run git fetch origin main',
          'FAIL-01',
        ),
      ],
    }
  }

  const { commit, head, ref } = found
  const base =
    commit === head ? { problems: [], sizes } : baseOf(policy, commit)

  if (base.sizes === undefined) {
    return { notes: [], problems: base.problems }
  }

  return {
    notes: [
      `${sizes.total.wire - base.sizes.total.wire} wire bytes added to ${commit.slice(0, 12)} on ${ref}`,
    ],
    problems: growthProblems(
      sizes,
      base.sizes,
      policy.growth.branch_max_bytes,
      deviations,
    ),
  }
}

export const checkSize = async (policy: Policy): Promise<Outcome> => {
  assert(policy.routes.length > 0)

  const measured = measure(policy, process.cwd())
  const deviations = deviationsOf(policy)

  if (measured.problems.length > 0) {
    return { notes: [], problems: measured.problems }
  }

  const growth = growthOf(policy, measured.sizes, deviations)

  assert(measured.sizes.total.wire > 0)

  return {
    notes: [
      `${measured.sizes.total.wire} wire bytes in ${Object.keys(measured.sizes.files).length} files`,
      ...sizeNotesOf(measured.sizes),
      ...growth.notes,
    ],
    problems: [
      ...fileLimitProblems(
        measured.sizes.files,
        measured.groupOf,
        policy.files,
        deviations,
      ),
      ...routeProblems(measured.sizes.routes, policy, deviations),
      ...growth.problems,
    ],
  }
}
