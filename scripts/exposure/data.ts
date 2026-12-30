import { type Outcome } from '../gates.ts'
import { exists, readText } from '../io.ts'
import { convexProblems, folderProblems } from './convexChecks.ts'
import {
  firestoreProblems,
  migrationProblems,
  packageProblems,
  postgresTestProblems,
  type TextFile,
} from './dataChecks.ts'
import { type Policy, problem } from './shared.ts'
import assert from 'node:assert'
import { readdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const PACKAGE_PATH = 'package.json'
const FILES_MAX = 10_000
const KINDS = ['none', 'postgres', 'firestore', 'convex']
const CONVEX_CONFIG = 'convex.json'
const COMPONENT_FILE = 'convex.config.ts'

type Package = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

const dependenciesOf = (): string[] => {
  const parsed = JSON.parse(readText(PACKAGE_PATH)) as Package
  const names = [
    ...Object.keys(parsed.dependencies ?? {}),
    ...Object.keys(parsed.devDependencies ?? {}),
  ]

  assert(names.length > 0)
  assert(names.length <= FILES_MAX)

  return names
}

const textFilesOf = (folder: string, extension: string): TextFile[] => {
  assert(folder.length > 0)
  assert(extension.startsWith('.'))

  if (!exists(folder)) {
    return []
  }

  const names = readdirSync(folder)
    .filter((name) => name.endsWith(extension))
    .toSorted()

  assert(names.length <= FILES_MAX)

  return names.map((name) => [join(folder, name), readText(join(folder, name))])
}

const postgresProblems = (postgres: Policy['data']['postgres']): string[] => {
  assert(postgres.migrations.length > 0)
  assert(postgres.tests.length > 0)

  if (!exists(postgres.migrations)) {
    return [
      problem(
        `data.kind is postgres and ${postgres.migrations} is missing`,
        `Create ${postgres.migrations} with the first migration`,
        'DATA-02',
      ),
    ]
  }

  return [
    ...migrationProblems(
      textFilesOf(postgres.migrations, '.sql'),
      postgres.anon_readable,
    ),
    ...postgresTestProblems(
      postgres.anon_readable,
      textFilesOf(postgres.tests, '.sql'),
    ),
  ]
}

// The files of a folder and its subfolders. A nested component is not an API of the app, so it stays out.
const convexFilesOf = (folder: string): TextFile[] => {
  assert(folder.length > 0)

  if (!exists(folder)) {
    return []
  }

  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted()
  const components = paths
    .filter((path) => basename(path) === COMPONENT_FILE)
    .map((path) => `${dirname(path)}/`)
    .filter((component) => component !== `${join(folder)}/`)

  assert(paths.length <= FILES_MAX)

  return paths
    .filter(
      (path) => !components.some((component) => path.startsWith(component)),
    )
    .map((path) => [path, readText(path)])
}

const convexLayerProblems = (convex: Policy['data']['convex']): string[] => {
  assert(CONVEX_CONFIG.endsWith('.json'))

  if (convex === undefined) {
    return [
      problem(
        'data.kind is convex and data.convex is missing',
        'Add data.convex with functions, guard, and anon_callable to exposure/policy.yaml',
        'DATA-09',
      ),
    ]
  }

  assert(convex.functions.length > 0)

  return [
    ...folderProblems(
      convex,
      exists(CONVEX_CONFIG) ? readText(CONVEX_CONFIG) : undefined,
    ),
    ...convexProblems(convex, convexFilesOf(convex.functions)),
  ]
}

const kindProblems = (data: Policy['data']): string[] => {
  assert(KINDS.length === 4)
  assert(typeof data.kind === 'string')

  if (data.kind === 'convex') {
    return convexLayerProblems(data.convex)
  }

  if (data.kind === 'postgres') {
    return postgresProblems(data.postgres)
  }

  if (data.kind === 'firestore') {
    return firestoreProblems(
      exists(data.firestore.rules) ? readText(data.firestore.rules) : undefined,
      exists(data.firestore.tests) ? readText(data.firestore.tests) : undefined,
    )
  }

  if (data.kind === 'none') {
    return []
  }

  return [
    problem(
      `data.kind is ${data.kind}, and the kinds are ${KINDS.join(', ')}`,
      `Set data.kind to one of ${KINDS.join(', ')}`,
      'DATA-01',
    ),
  ]
}

export const checkData = (policy: Policy): Outcome => {
  assert(policy.gates.length > 0)
  assert(typeof policy.data.kind === 'string')

  const problems = [
    ...packageProblems(
      policy.data.kind,
      policy.data.packages,
      dependenciesOf(),
    ),
    ...kindProblems(policy.data),
  ]

  assert(problems.length <= FILES_MAX)

  return { notes: [`data layer: ${policy.data.kind}`], problems }
}
