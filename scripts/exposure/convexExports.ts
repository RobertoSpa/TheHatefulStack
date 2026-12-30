import {
  bareOf,
  declarationOf,
  type Origin,
  originOf,
  type Sources,
  statementDeclarationsOf,
  targetOf,
} from './convexSyntax.ts'
import assert from 'node:assert'
import ts from 'typescript'

// One export of a file. A node of undefined is a value that the file does not show.
export type Export = { name: string; node: ts.Node | undefined }

const HOPS_MAX = 100
const EXPORTS_MAX = 10_000

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean => {
  assert(node.kind !== ts.SyntaxKind.Unknown)
  assert(kind !== ts.SyntaxKind.Unknown)

  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : []

  return (modifiers ?? []).some((modifier) => modifier.kind === kind)
}

const listExportsOf = (statement: ts.ExportDeclaration): Export[] => {
  const clause = statement.exportClause

  assert(statement.pos >= 0)

  if (statement.isTypeOnly) {
    return []
  }

  if (clause === undefined) {
    return [{ name: '*', node: undefined }]
  }

  if (ts.isNamespaceExport(clause)) {
    return [{ name: clause.name.text, node: undefined }]
  }

  assert(clause.elements.length <= EXPORTS_MAX)

  return clause.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => ({ name: element.name.text, node: element }))
}

const declarationExportOf = (declaration: ts.Declaration): Export => {
  const text = ts.getNameOfDeclaration(declaration)?.getText()
  const name = hasModifier(declaration, ts.SyntaxKind.DefaultKeyword)
    ? 'default'
    : text

  assert(name !== undefined)
  assert(name.length > 0)

  if (ts.isVariableDeclaration(declaration)) {
    return { name, node: declaration.initializer }
  }

  // A name of { a, b } = value does not show its own value.
  return {
    name,
    node: ts.isBindingElement(declaration) ? undefined : declaration,
  }
}

export const exportsOf = (source: ts.SourceFile): Export[] => {
  assert(source.fileName.length > 0)

  const found = source.statements.flatMap((statement): Export[] => {
    if (ts.isExportAssignment(statement)) {
      return [{ name: 'default', node: statement.expression }]
    }

    if (ts.isExportDeclaration(statement)) {
      return listExportsOf(statement)
    }

    return hasModifier(statement, ts.SyntaxKind.ExportKeyword)
      ? statementDeclarationsOf(statement).map((one) =>
          declarationExportOf(one),
        )
      : []
  })

  assert(found.length <= EXPORTS_MAX)

  return found
}

const exportNodeOf = (
  { from, name }: Origin,
  sources: Sources,
): ts.Node | undefined => {
  assert(from.length > 0)
  assert(name.length > 0)

  const source = sources.get(from) ?? sources.get(`${from}/index`)

  return source === undefined
    ? undefined
    : exportsOf(source).find((one) => one.name === name)?.node
}

// One step from a name to its value, or undefined at a value.
const nextOf = (node: ts.Node, sources: Sources): ts.Node | undefined => {
  assert(node.kind !== ts.SyntaxKind.Unknown)
  assert(sources.size > 0)

  if (ts.isExportSpecifier(node)) {
    const local = node.propertyName ?? node.name
    const { moduleSpecifier } = node.parent.parent

    return moduleSpecifier === undefined
      ? local
      : exportNodeOf(
          {
            from: targetOf(node.getSourceFile(), moduleSpecifier),
            name: local.text,
          },
          sources,
        )
  }

  if (ts.isVariableDeclaration(node)) {
    return node.initializer
  }

  const origin = originOf(node)
  const imported =
    origin === undefined ? undefined : exportNodeOf(origin, sources)

  return (
    imported ??
    (ts.isIdentifier(node) ? declarationOf(node.text, node) : undefined)
  )
}

// The value that a name stands for, through each constant, import, and export.
export const valueOf = (node: ts.Node, sources: Sources): ts.Node => {
  let current = bareOf(node)

  for (let hop = 0; hop < HOPS_MAX; hop += 1) {
    const next = nextOf(current, sources)

    if (next === undefined) {
      return current
    }

    current = bareOf(next)
  }

  throw new Error(`a name in ${node.getSourceFile().fileName} does not end`)
}

export const propertyOf = (
  object: ts.ObjectLiteralExpression,
  name: string,
): ts.Node | undefined => {
  assert(name.length > 0)
  assert(object.properties.length <= EXPORTS_MAX)

  const found = object.properties.find(
    (property) => property.name?.getText() === name,
  )

  if (found === undefined) {
    return undefined
  }

  if (ts.isPropertyAssignment(found)) {
    return found.initializer
  }

  return ts.isShorthandPropertyAssignment(found) ? found.name : found
}
