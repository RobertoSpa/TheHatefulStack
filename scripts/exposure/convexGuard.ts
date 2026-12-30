import { valueOf } from './convexExports.ts'
import { type Exposed, type Project } from './convexFunctions.ts'
import {
  bareOf,
  callsOf,
  isCodeFile,
  originOf,
  type Sources,
  stemOf,
} from './convexSyntax.ts'
import { problem } from './shared.ts'
import assert from 'node:assert'
import ts from 'typescript'

// What the handler does with the guard. Rules DATA-09 and DATA-10.
type Verdict =
  | { call: ts.CallExpression; kind: 'guarded' | 'no_context' }
  | { kind: 'no_guard' }

const FUNCTIONS_MAX = 10_000
const NODES_MAX = 1_000_000
const PARTS_MAX = 100
const AUTH_PACKAGE = '@convex-dev/auth/server'

const contextNameOf = (
  signature: ts.SignatureDeclaration,
): string | undefined => {
  const name = signature.parameters[0]?.name

  assert(signature.parameters.length <= PARTS_MAX)

  if (name === undefined || !ts.isIdentifier(name)) {
    return undefined
  }

  assert(name.text.length > 0)

  return name.text
}

const getsContext = (
  call: ts.CallExpression,
  context: string | undefined,
): boolean => {
  const [first] = call.arguments

  assert(context !== '')
  assert(call.arguments.length <= PARTS_MAX)

  return first !== undefined && ts.isIdentifier(first) && first.text === context
}

// The part of an expression that always runs, or undefined at its end.
const innerOf = (node: ts.Node): ts.Node | undefined => {
  assert(node.kind !== ts.SyntaxKind.Unknown)
  assert(node.pos >= 0)

  if (ts.isBinaryExpression(node)) {
    return node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ? node.right
      : node.left
  }

  if (ts.isPrefixUnaryExpression(node)) {
    return node.operand
  }

  return ts.isAwaitExpression(node) || ts.isPropertyAccessExpression(node)
    ? node.expression
    : undefined
}

// The parts of an expression from the outside to the first call.
const partsOf = (expression: ts.Expression): ts.Node[] => {
  const parts: ts.Node[] = []
  let current: ts.Node | undefined = expression

  for (let hop = 0; hop < PARTS_MAX && current !== undefined; hop += 1) {
    const bare = bareOf(current)

    parts.push(bare)
    current = innerOf(bare)
  }

  assert(parts.length > 0)
  assert(current === undefined, `an expression has over ${PARTS_MAX} parts`)

  return parts
}

const expressionVerdictOf = (
  expression: ts.Expression,
  context: string | undefined,
  guard: string,
): Verdict => {
  const parts = partsOf(expression)
  const call = parts.at(-1)

  assert(guard.length > 0)
  assert(call !== undefined)

  if (!ts.isCallExpression(call) || originOf(call.expression)?.from !== guard) {
    return { kind: 'no_guard' }
  }

  if (!getsContext(call, context)) {
    return { call, kind: 'no_context' }
  }

  // A promise with no await rejects after the handler did its work.
  return parts.some((part) => ts.isAwaitExpression(part))
    ? { call, kind: 'guarded' }
    : { kind: 'no_guard' }
}

const statementExpressionsOf = (statement: ts.Statement): ts.Expression[] => {
  assert(statement.kind !== ts.SyntaxKind.Unknown)
  assert(statement.pos >= 0)

  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(
      ({ initializer }) => initializer ?? [],
    )
  }

  return ts.isExpressionStatement(statement) || ts.isIfStatement(statement)
    ? [statement.expression]
    : []
}

// True when the statement can end the handler, so a guard after it can be skipped.
const canReturn = (statement: ts.Statement): boolean => {
  const queue = new Set<ts.Node>([statement])

  assert(statement.pos >= 0)

  // A Set also gives the items that the loop adds.
  for (const node of queue) {
    assert(queue.size <= NODES_MAX)

    if (ts.isReturnStatement(node)) {
      return true
    }

    node.forEachChild((child) => {
      if (!ts.isFunctionLike(child)) {
        queue.add(child)
      }
    })
  }

  return false
}

// The statements that the lint rule require-access-control of Convex reads.
const expressionsOf = (handler: ts.SignatureDeclaration): ts.Expression[] => {
  const body = 'body' in handler ? handler.body : undefined

  assert(handler.pos >= 0)

  if (body === undefined || !ts.isBlock(body)) {
    return []
  }

  const end = body.statements.findIndex(
    (one) => ts.isThrowStatement(one) || canReturn(one),
  )
  // The condition of an if runs before its return, so the statement at the end counts.
  const reached =
    end === -1 ? body.statements : body.statements.slice(0, end + 1)

  assert(reached.length <= body.statements.length)

  return reached.flatMap((one) => statementExpressionsOf(one))
}

const verdictOf = (
  handler: ts.SignatureDeclaration | undefined,
  guard: string,
): Verdict => {
  assert(guard.length > 0)
  assert(!isCodeFile(guard))

  if (handler === undefined) {
    return { kind: 'no_guard' }
  }

  const verdicts = expressionsOf(handler).map((expression) =>
    expressionVerdictOf(expression, contextNameOf(handler), guard),
  )

  return (
    verdicts.find(({ kind }) => kind === 'guarded') ??
    verdicts.find(({ kind }) => kind === 'no_context') ?? { kind: 'no_guard' }
  )
}

const isAuthenticationCall = (
  call: ts.CallExpression,
  context: string | undefined,
): boolean => {
  assert(context !== '')
  assert(call.arguments.length <= PARTS_MAX)

  if (call.expression.getText() === `${context}.auth.getUserIdentity`) {
    return true
  }

  const origin = originOf(call.expression)

  return (
    getsContext(call, context) &&
    origin?.from === AUTH_PACKAGE &&
    origin.name === 'getAuthUserId'
  )
}

// True when the function gives its own context to an authentication call. Rule DATA-10.
const readsCaller = (first: ts.Node, sources: Sources): boolean => {
  const queue = new Set([first])

  assert(sources.size > 0)

  // A Set also gives the items that the loop adds, and it holds each item one time.
  for (const node of queue) {
    assert(queue.size <= FUNCTIONS_MAX)

    const context = ts.isFunctionLike(node) ? contextNameOf(node) : undefined
    const calls = context === undefined ? [] : callsOf(node)

    if (calls.some((call) => isAuthenticationCall(call, context))) {
      return true
    }

    for (const call of calls.filter((one) => getsContext(one, context))) {
      queue.add(valueOf(call.expression, sources))
    }
  }

  return false
}

const verdictProblems = (
  { name, path }: Exposed,
  verdict: Verdict,
  guardPath: string,
): string[] => {
  assert(name.length > 0)
  assert(guardPath.length > 0)

  if (verdict.kind === 'no_guard') {
    return [
      problem(
        `${path} exposes ${name}, and its handler does not call the guard`,
        `Call and await a function of ${guardPath} in the first statements of the handler, or add ${name} to data.convex.anon_callable`,
        'DATA-09',
      ),
    ]
  }

  if (verdict.kind === 'no_context') {
    const guard = originOf(verdict.call.expression)?.name ?? ''

    return [
      problem(
        `${name} calls ${guard}, and the first argument is not the context of the handler`,
        `Give the context of ${name} to ${guard} as its first argument`,
        'DATA-10',
      ),
    ]
  }

  return []
}

export const guardProblems = (
  exposed: Exposed[],
  { convex, sources }: Project,
): string[] => {
  assert(exposed.length <= FUNCTIONS_MAX)

  const verdicts = exposed.map((one): [Exposed, Verdict] => [
    one,
    verdictOf(one.handler, stemOf(convex.guard)),
  ])
  const guards = new Map(
    verdicts.flatMap(([, verdict]) =>
      verdict.kind === 'guarded'
        ? [[originOf(verdict.call.expression)?.name ?? '', verdict.call]]
        : [],
    ),
  )

  assert(guards.size <= exposed.length)

  return [
    ...verdicts.flatMap(([one, verdict]) =>
      verdictProblems(one, verdict, convex.guard),
    ),
    ...[...guards]
      .filter(
        ([, call]) => !readsCaller(valueOf(call.expression, sources), sources),
      )
      .map(([name]) =>
        problem(
          `${convex.guard} exports ${name}, and it does not read the caller from the authentication context`,
          `Read the caller with ctx.auth.getUserIdentity() in ${name}`,
          'DATA-10',
        ),
      ),
  ]
}
