import { exportsOf, propertyOf, valueOf } from './convexExports.ts'
import {
  callsOf,
  descendantsOf,
  GLOBAL,
  isCodeFile,
  originOf,
  rootOf,
  type Sources,
  stemOf,
} from './convexSyntax.ts'
import { type Policy } from './shared.ts'
import assert from 'node:assert'
import { basename, relative } from 'node:path'
import ts from 'typescript'

export type Convex = NonNullable<Policy['data']['convex']>
// One function or one route that a client can call.
export type Exposed = {
  handler: ts.SignatureDeclaration | undefined
  name: string
  path: string
}
export type Project = { convex: Convex; sources: Sources }

const EXPOSED_MAX = 10_000
const SERVER_PACKAGE = 'convex/server'
// The places whose values are not functions, if no public constructor is in them.
const KNOWN_ORIGINS = new Set(['convex/values', GLOBAL, SERVER_PACKAGE])
const TEST_STEM = /\.(?:spec|test)$/u
// The constructors of docs.convex.dev/generated-api/server that a client can call.
const PUBLIC_CONSTRUCTORS = new Set([
  'action',
  'actionGeneric',
  'mutation',
  'mutationGeneric',
  'query',
  'queryGeneric',
])
// A value of one of these kinds is not a registered function.
const VALUE_KINDS = new Set([
  ts.SyntaxKind.ArrayLiteralExpression,
  ts.SyntaxKind.ArrowFunction,
  ts.SyntaxKind.BigIntLiteral,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.ClassExpression,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.NewExpression,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.NullKeyword,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.RegularExpressionLiteral,
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.TemplateExpression,
  ts.SyntaxKind.TrueKeyword,
])

// The files that `convex deploy` reads as functions.
const isDeployed = (path: string, folder: string): boolean => {
  assert(path.length > 0)
  assert(folder.length > 0)

  const inside = relative(folder, path)
  const base = basename(path)

  return (
    isCodeFile(path) &&
    !inside.startsWith('_generated/') &&
    !inside.includes(' ') &&
    !/^[#.]/u.test(base) &&
    base.split('.').length === 2 &&
    stemOf(base) !== 'schema'
  )
}

// The name of a Convex constructor, such as query, or undefined for a different value.
const constructorOf = (
  value: ts.Node,
  { convex }: Project,
): string | undefined => {
  const origin = ts.isCallExpression(value)
    ? originOf(value.expression)
    : undefined

  assert(convex.functions.length > 0)
  assert(origin?.name !== '')

  return origin?.from === SERVER_PACKAGE ||
    origin?.from === `${convex.functions}/_generated/server`
    ? origin.name
    : undefined
}

// True for DEBUG && query({}) and Object.assign(query({}), {}).
const holdsPublic = (value: ts.Node, project: Project): boolean => {
  assert(value.kind !== ts.SyntaxKind.Unknown)
  assert(project.sources.size > 0)

  return descendantsOf(value)
    .filter((node) => ts.isIdentifier(node) || ts.isCallExpression(node))
    .map((node) => constructorOf(valueOf(node, project.sources), project))
    .some((name) => name !== undefined && PUBLIC_CONSTRUCTORS.has(name))
}

const isPublic = (node: ts.Node | undefined, project: Project): boolean => {
  assert(project.sources.size > 0)

  if (node === undefined) {
    return true
  }

  const value = valueOf(node, project.sources)
  const constructor = constructorOf(value, project)
  const root = rootOf(value)

  assert(root.kind !== ts.SyntaxKind.Unknown)

  if (constructor !== undefined) {
    return PUBLIC_CONSTRUCTORS.has(constructor)
  }

  if (VALUE_KINDS.has(value.kind) || ts.isMetaProperty(root)) {
    return false
  }

  const isKnown =
    ts.isBinaryExpression(value) ||
    KNOWN_ORIGINS.has(originOf(root)?.from ?? '')

  // A value of a library or of a local builder can be a function, so it counts as one.
  return !isKnown || holdsPublic(value, project)
}

const handlerOf = (
  node: ts.Node | undefined,
  { sources }: Project,
): ts.SignatureDeclaration | undefined => {
  assert(sources.size > 0)

  const call = node === undefined ? undefined : valueOf(node, sources)
  const first =
    call !== undefined && ts.isCallExpression(call)
      ? call.arguments[0]
      : undefined

  if (first === undefined) {
    return undefined
  }

  const config = valueOf(first, sources)
  const handler = ts.isObjectLiteralExpression(config)
    ? propertyOf(config, 'handler')
    : config

  if (handler === undefined) {
    return undefined
  }

  const value = valueOf(handler, sources)

  assert(value.kind !== ts.SyntaxKind.Unknown)

  return ts.isFunctionLike(value) ? value : undefined
}

export const functionsOf = (project: Project): Exposed[] => {
  const folder = project.convex.functions

  assert(folder.length > 0)

  const found = [...project.sources.values()]
    .filter(({ fileName }) => isDeployed(fileName, folder))
    .flatMap((source) =>
      exportsOf(source)
        .filter(({ node }) => isPublic(node, project))
        .map(({ name, node }) => ({
          handler: handlerOf(node, project),
          name: `${relative(folder, stemOf(source.fileName))}:${name}`,
          path: source.fileName,
        })),
    )

  assert(found.length <= EXPOSED_MAX)

  return found
}

export const textOf = (node: ts.Node | undefined): string => {
  const text =
    node !== undefined && ts.isStringLiteralLike(node)
      ? node.text
      : (node?.getText() ?? '')

  assert(typeof text === 'string')
  assert(!text.includes('\0'))

  return text
}

const routeOf = (call: ts.CallExpression, project: Project): Exposed => {
  const path = call.getSourceFile().fileName
  const [first] = call.arguments

  assert(path.length > 0)
  assert(first !== undefined)

  const spec = valueOf(first, project.sources)

  if (!ts.isObjectLiteralExpression(spec)) {
    return { handler: undefined, name: textOf(first), path }
  }

  const wordOf = (name: string): string | undefined => {
    const node = propertyOf(spec, name)

    return node === undefined
      ? undefined
      : textOf(valueOf(node, project.sources))
  }

  const prefix = wordOf('pathPrefix')
  const place = prefix === undefined ? (wordOf('path') ?? '') : `${prefix}*`

  return {
    handler: handlerOf(propertyOf(spec, 'handler'), project),
    name: `${wordOf('method') ?? ''} ${place}`,
    path,
  }
}

// A router can go to a helper, so a call with a route object counts for each receiver.
const isRouteCall = (call: ts.CallExpression, project: Project): boolean => {
  const callee = call.expression
  const [first] = call.arguments

  assert(project.sources.size > 0)
  assert(callee.pos >= 0)

  if (
    first === undefined ||
    !ts.isPropertyAccessExpression(callee) ||
    callee.name.text !== 'route'
  ) {
    return false
  }

  const router = valueOf(callee.expression, project.sources)
  const spec = valueOf(first, project.sources)

  return (
    constructorOf(router, project) === 'httpRouter' ||
    (ts.isObjectLiteralExpression(spec) &&
      propertyOf(spec, 'handler') !== undefined)
  )
}

// Convex serves the router that http.ts exports. Other files can add routes to it.
export const routesOf = (project: Project): Exposed[] => {
  const { convex, sources } = project

  assert(sources.size > 0)

  if (!sources.has(`${convex.functions}/http`)) {
    return []
  }

  const routes = [...sources]
    .filter(([stem]) => !TEST_STEM.test(stem))
    .flatMap(([, source]) => callsOf(source))
    .filter((call) => isRouteCall(call, project))
    .map((call) => routeOf(call, project))

  assert(routes.length <= EXPOSED_MAX)

  return routes
}
