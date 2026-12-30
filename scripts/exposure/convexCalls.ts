import { propertyOf, valueOf } from './convexExports.ts'
import { type Exposed, type Project, textOf } from './convexFunctions.ts'
import {
  callsOf,
  descendantsOf,
  originOf,
  rootOf,
  type Sources,
} from './convexSyntax.ts'
import { problem } from './shared.ts'
import assert from 'node:assert'
import ts from 'typescript'

type Request = { method: string; path: string }

const EXPOSED_MAX = 10_000
const PARTS_MAX = 100
const TEST_PACKAGE = 'convex-test'
const TEST_METHODS = new Set(['action', 'mutation', 'query'])
const AUTHORIZATION = /authorization/iu

const isConvexTest = (call: ts.CallExpression): boolean => {
  const origin = originOf(call.expression)

  assert(origin?.from !== '')
  assert(call.arguments.length <= PARTS_MAX)

  return origin?.from === TEST_PACKAGE && origin.name === 'convexTest'
}

const isAnonymousHelper = (helper: ts.Node): boolean => {
  assert(helper.kind !== ts.SyntaxKind.Unknown)
  assert(helper.pos >= 0)

  return (
    ts.isFunctionLike(helper) &&
    callsOf(helper).some((call) => isConvexTest(call)) &&
    !descendantsOf(helper).some(
      (node) => ts.isIdentifier(node) && node.text === 'withIdentity',
    )
  )
}

// The call that made a test client, with no withRequestMetadata around it.
const clientCallOf = (client: ts.Node, sources: Sources): ts.Node => {
  let current = valueOf(client, sources)

  for (let hop = 0; hop < PARTS_MAX; hop += 1) {
    const callee = ts.isCallExpression(current) ? current.expression : undefined

    if (
      callee === undefined ||
      !ts.isPropertyAccessExpression(callee) ||
      callee.name.text !== 'withRequestMetadata'
    ) {
      return current
    }

    current = valueOf(callee.expression, sources)
  }

  throw new Error(`a test client has more than ${PARTS_MAX} parts`)
}

// True when the client comes from convexTest and no withIdentity gives it a caller.
const isAnonymous = (client: ts.Node, sources: Sources): boolean => {
  const call = clientCallOf(client, sources)

  assert(call.kind !== ts.SyntaxKind.Unknown)
  assert(sources.size > 0)

  return (
    ts.isCallExpression(call) &&
    (isConvexTest(call) || isAnonymousHelper(valueOf(call.expression, sources)))
  )
}

// api.foo.list.send names the function foo/list:send.
const functionNameOf = (
  reference: ts.Node | undefined,
  { convex }: Project,
): string | undefined => {
  assert(convex.functions.length > 0)

  if (reference === undefined || !ts.isPropertyAccessExpression(reference)) {
    return undefined
  }

  const origin = originOf(rootOf(reference))
  const segments = reference
    .getText()
    .replaceAll(/\s/gu, '')
    .split('.')
    .slice(1)

  assert(segments.length > 0)

  return origin?.from === `${convex.functions}/_generated/api` &&
    origin.name === 'api'
    ? `${segments.slice(0, -1).join('/')}:${segments.at(-1) ?? ''}`
    : undefined
}

const requestOf = (call: ts.CallExpression): Request | undefined => {
  const [path, init] = call.arguments

  assert(call.arguments.length <= PARTS_MAX)

  if (path === undefined || !ts.isStringLiteralLike(path)) {
    return undefined
  }

  const [pathname] = path.text.split(/[#?]/u)

  assert(pathname !== undefined)

  if (init === undefined) {
    return { method: 'GET', path: pathname }
  }

  if (
    !ts.isObjectLiteralExpression(init) ||
    AUTHORIZATION.test(init.getText())
  ) {
    return undefined
  }

  const method = propertyOf(init, 'method')

  return {
    method: method === undefined ? 'GET' : textOf(method),
    path: pathname,
  }
}

const answers = (route: string, { method, path }: Request): boolean => {
  const request = `${method} ${path}`

  assert(method.length > 0)
  assert(route.length > 0)

  return route.endsWith('*')
    ? request.startsWith(route.slice(0, -1))
    : request === route
}

const methodOf = (call: ts.CallExpression): string => {
  assert(call.pos >= 0)
  assert(call.expression.pos >= 0)

  return ts.isPropertyAccessExpression(call.expression)
    ? call.expression.name.text
    : ''
}

// The calls of the test files that have no caller.
const anonymousCallsOf = ({ sources }: Project): ts.CallExpression[] => {
  assert(sources.size > 0)

  const calls = [...sources]
    .filter(([stem]) => stem.endsWith('.test'))
    .flatMap(([, source]) => callsOf(source))
    .filter(
      ({ expression }) =>
        ts.isPropertyAccessExpression(expression) &&
        isAnonymous(expression.expression, sources),
    )

  assert(calls.every((call) => methodOf(call) !== ''))

  return calls
}

// Rule DATA-11.
export const testProblems = (
  exposed: Exposed[],
  project: Project,
): string[] => {
  assert(exposed.length <= EXPOSED_MAX)

  const calls = anonymousCallsOf(project)
  const called = calls
    .filter((call) => TEST_METHODS.has(methodOf(call)))
    .map((call) => functionNameOf(call.arguments[0], project))
  const requests = calls
    .filter((call) => methodOf(call) === 'fetch')
    .flatMap((call) => requestOf(call) ?? [])

  assert(called.length + requests.length <= calls.length)

  return exposed
    .filter(
      ({ name }) =>
        !called.includes(name) &&
        !requests.some((request) => answers(name, request)),
    )
    .map(({ name }) =>
      problem(
        `no test file calls ${name} with no caller`,
        `Write a convex-test test that calls ${name} with no withIdentity`,
        'DATA-11',
      ),
    )
}
