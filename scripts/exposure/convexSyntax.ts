import assert from 'node:assert'
import { dirname, join } from 'node:path'
import ts from 'typescript'

// The module and the name that an identifier comes from.
export type Origin = { from: string; name: string }
// Each source file, by its path with no file ending.
export type Sources = Map<string, ts.SourceFile>

const HOPS_MAX = 100
const NODES_MAX = 1_000_000
const CODE_FILE = /\.[cm]?[jt]sx?$/u
const LOCAL = 'local'
export const GLOBAL = 'global'

export const isCodeFile = (path: string): boolean => {
  assert(path.length > 0)
  assert(!path.includes('\n'))

  return CODE_FILE.test(path)
}

// ./access, ./access.ts, and ./access.js name one module.
export const stemOf = (path: string): string => {
  assert(path.length > 0)

  const stem = path.replace(CODE_FILE, '')

  assert(stem.length <= path.length)

  return stem
}

export const sourcesOf = (files: Array<[string, string]>): Sources => {
  assert(files.length <= NODES_MAX)

  const sources: Sources = new Map(
    files
      .filter(([path]) => isCodeFile(path))
      .map(([path, text]) => [
        stemOf(path),
        ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true),
      ]),
  )

  assert(sources.size <= files.length)

  return sources
}

// A generated type file holds no code, so it always parses.
export const parses = (source: ts.SourceFile): boolean => {
  assert(source.fileName.length > 0)

  if (source.isDeclarationFile) {
    return true
  }

  const { diagnostics } = ts.transpileModule(source.text, {
    compilerOptions: { target: ts.ScriptTarget.Latest },
    fileName: source.fileName,
    reportDiagnostics: true,
  })

  assert(diagnostics !== undefined)

  return diagnostics.length === 0
}

export const descendantsOf = (root: ts.Node): ts.Node[] => {
  const found = new Set([root])

  // A Set also gives the items that the loop adds.
  for (const node of found) {
    assert(found.size <= NODES_MAX)

    node.forEachChild((child) => {
      found.add(child)
    })
  }

  assert(found.size > 0)

  return [...found]
}

export const callsOf = (root: ts.Node): ts.CallExpression[] => {
  const nodes = descendantsOf(root)
  const calls = nodes.filter((node) => ts.isCallExpression(node))

  assert(nodes.length > 0)
  assert(calls.length <= nodes.length)

  return calls
}

// The expression with no parentheses and no type mark around it.
export const bareOf = (node: ts.Node): ts.Node => {
  let current = node

  for (let hop = 0; hop < HOPS_MAX; hop += 1) {
    if (
      !ts.isParenthesizedExpression(current) &&
      !ts.isAsExpression(current) &&
      !ts.isSatisfiesExpression(current) &&
      !ts.isNonNullExpression(current)
    ) {
      return current
    }

    current = current.expression
  }

  throw new Error(`an expression has more than ${HOPS_MAX} wrappers`)
}

// The one name of a declaration, or each name of { a, b: c }.
const namesOf = (
  declaration: ts.ParameterDeclaration | ts.VariableDeclaration,
): ts.Declaration[] => {
  if (ts.isIdentifier(declaration.name)) {
    return [declaration]
  }

  const elements = descendantsOf(declaration.name)
    .filter((node) => ts.isBindingElement(node))
    .filter((element) => ts.isIdentifier(element.name))

  assert(elements.length <= NODES_MAX)
  assert(elements.every((element) => element.pos >= declaration.pos))

  return elements
}

const importNodesOf = (statement: ts.ImportDeclaration): ts.Declaration[] => {
  const clause = statement.importClause

  assert(ts.isStringLiteral(statement.moduleSpecifier))

  if (clause === undefined) {
    return []
  }

  const bindings = clause.namedBindings
  const nodes: ts.Declaration[] = clause.name === undefined ? [] : [clause]

  assert(nodes.length <= 1)

  if (bindings === undefined) {
    return nodes
  }

  return ts.isNamespaceImport(bindings)
    ? [...nodes, bindings]
    : [...nodes, ...bindings.elements]
}

export const statementDeclarationsOf = (
  statement: ts.Statement,
): ts.Declaration[] => {
  assert(statement.kind !== ts.SyntaxKind.Unknown)
  assert(statement.pos >= 0)

  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((one) => namesOf(one))
  }

  if (ts.isImportDeclaration(statement)) {
    return importNodesOf(statement)
  }

  return ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isEnumDeclaration(statement)
    ? [statement]
    : []
}

const scopeDeclarationsOf = (scope: ts.Node): ts.Declaration[] => {
  assert(scope.kind !== ts.SyntaxKind.Unknown)
  assert(scope.pos >= 0)

  if (ts.isSourceFile(scope) || ts.isBlock(scope)) {
    return scope.statements.flatMap((one) => statementDeclarationsOf(one))
  }

  return ts.isFunctionLike(scope)
    ? [...scope.parameters].flatMap((one) =>
        ts.isParameter(one) ? namesOf(one) : [],
      )
    : []
}

const nameOf = (declaration: ts.Declaration): string | undefined => {
  const name = ts.isImportClause(declaration)
    ? declaration.name
    : ts.getNameOfDeclaration(declaration)

  assert(declaration.kind !== ts.SyntaxKind.Unknown)
  assert(declaration.pos >= 0)

  return name?.getText()
}

// The nearest declaration of a name, from the scope of the node to the file.
export const declarationOf = (
  name: string,
  node: ts.Node,
): ts.Declaration | undefined => {
  assert(name.length > 0)

  let scope = node

  for (let hop = 0; hop < NODES_MAX; hop += 1) {
    const found = scopeDeclarationsOf(scope).find((one) => nameOf(one) === name)

    if (found !== undefined || ts.isSourceFile(scope)) {
      return found
    }

    scope = scope.parent
  }

  throw new Error(`the scopes of ${name} do not end`)
}

export const targetOf = (
  source: ts.SourceFile,
  specifier: ts.Expression,
): string => {
  assert(ts.isStringLiteral(specifier))
  assert(specifier.text.length > 0)

  return specifier.text.startsWith('.')
    ? stemOf(join(dirname(source.fileName), specifier.text))
    : specifier.text
}

const importOf = (declaration: ts.Declaration): Origin | undefined => {
  const statement = ts.findAncestor(declaration, ts.isImportDeclaration)

  if (statement === undefined) {
    return undefined
  }

  const from = targetOf(declaration.getSourceFile(), statement.moduleSpecifier)

  assert(from.length > 0)
  assert(from !== LOCAL)

  if (ts.isImportSpecifier(declaration)) {
    return { from, name: (declaration.propertyName ?? declaration.name).text }
  }

  return { from, name: ts.isNamespaceImport(declaration) ? '*' : 'default' }
}

const identifierOriginOf = (identifier: ts.Identifier): Origin => {
  assert(identifier.text.length > 0)

  const declaration = declarationOf(identifier.text, identifier)
  const origin =
    declaration === undefined
      ? { from: GLOBAL, name: identifier.text }
      : (importOf(declaration) ?? { from: LOCAL, name: identifier.text })

  assert(origin.from.length > 0)

  return origin
}

// requireUser and Access.requireUser of `import * as Access` have one origin.
export const originOf = (node: ts.Node): Origin | undefined => {
  const bare = bareOf(node)

  assert(bare.kind !== ts.SyntaxKind.Unknown)
  assert(bare.kind !== ts.SyntaxKind.ParenthesizedExpression)

  if (ts.isIdentifier(bare)) {
    return identifierOriginOf(bare)
  }

  if (ts.isPropertyAccessExpression(bare) && ts.isIdentifier(bare.expression)) {
    const { from, name } = identifierOriginOf(bare.expression)

    return name === '*' ? { from, name: bare.name.text } : undefined
  }

  return undefined
}

// The leftmost part of a.b(c).d, which is a.
export const rootOf = (node: ts.Node): ts.Node => {
  let current = bareOf(node)

  for (let hop = 0; hop < HOPS_MAX; hop += 1) {
    if (
      !ts.isCallExpression(current) &&
      !ts.isPropertyAccessExpression(current) &&
      !ts.isElementAccessExpression(current)
    ) {
      return current
    }

    current = bareOf(current.expression)
  }

  throw new Error(`an expression has more than ${HOPS_MAX} parts`)
}
