import { parseJson } from '../io.ts'
import { testProblems } from './convexCalls.ts'
import { type Convex, functionsOf, routesOf } from './convexFunctions.ts'
import { guardProblems } from './convexGuard.ts'
import { parses, sourcesOf, stemOf } from './convexSyntax.ts'
import { type TextFile } from './dataChecks.ts'
import { problem } from './shared.ts'
import assert from 'node:assert'
import { relative } from 'node:path'

const FILES_MAX = 10_000
// The folder of docs.convex.dev/production/project-configuration when convex.json names none.
const FOLDER_DEFAULT = 'convex'

// A gate that reads a folder that Convex does not deploy passes nothing.
export const folderProblems = (
  convex: Convex,
  configText: string | undefined,
): string[] => {
  assert(convex.functions.length > 0)
  assert(configText === undefined || typeof configText === 'string')

  const config = parseJson<{ functions?: string }>(configText ?? '{}')

  if (config === undefined) {
    return [
      problem(
        'convex.json is not JSON',
        'Correct the syntax of convex.json',
        'DATA-09',
      ),
    ]
  }

  const deployed = relative('.', config.functions ?? FOLDER_DEFAULT)

  return relative('.', convex.functions) === deployed
    ? []
    : [
        problem(
          `data.convex.functions is ${convex.functions}, and Convex deploys ${deployed}`,
          `Set data.convex.functions to ${deployed} in exposure/policy.yaml`,
          'DATA-09',
        ),
      ]
}

export const convexProblems = (policy: Convex, files: TextFile[]): string[] => {
  assert(policy.functions.length > 0)
  assert(files.length <= FILES_MAX)

  // convex/ and ./convex name one folder, and each file path starts with convex.
  const convex = {
    anon_callable: policy.anon_callable,
    functions: relative('.', policy.functions),
    guard: relative('.', policy.guard),
  }
  const project = { convex, sources: sourcesOf(files) }

  if (!project.sources.has(stemOf(convex.guard))) {
    return [
      problem(
        `data.convex.guard names ${convex.guard}, and the folder ${convex.functions} holds no such file`,
        `Create ${convex.guard} with a function that reads ctx.auth.getUserIdentity()`,
        'DATA-10',
      ),
    ]
  }

  const broken = [...project.sources.values()].filter((one) => !parses(one))

  if (broken.length > 0) {
    return broken.map(({ fileName }) =>
      problem(
        `${fileName} does not parse, so the gate cannot read its functions`,
        `Correct the syntax of ${fileName}`,
        'DATA-09',
      ),
    )
  }

  const exposed = [...functionsOf(project), ...routesOf(project)]
  const unknown = convex.anon_callable.filter(
    (listed) => !exposed.some(({ name }) => name === listed),
  )

  return [
    ...guardProblems(
      exposed.filter(({ name }) => !convex.anon_callable.includes(name)),
      project,
    ),
    ...unknown.map((listed) =>
      problem(
        `data.convex.anon_callable names ${listed}, and no file exposes it`,
        `Remove ${listed} from data.convex.anon_callable`,
        'DATA-09',
      ),
    ),
    ...testProblems(exposed, project),
  ]
}
