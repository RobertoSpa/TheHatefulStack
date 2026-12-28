import assert from 'node:assert'

// A parser gives outside data its type, and a row of data is not a state.
const PARSE_PATTERN = /(?:^|\/)src\/shared\/parse\//u
const FUNCTION_TYPES = new Set([
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
])
const EMPTY_TYPES = new Set(['TSNullKeyword', 'TSUndefinedKeyword'])

const isBooleanType = (type) => {
  assert(type !== undefined)

  if (type.type === 'TSLiteralType') {
    return typeof type.literal.value === 'boolean'
  }

  return type.type === 'TSBooleanKeyword'
}

const kindOfType = (type) => {
  if (type === undefined) {
    return undefined
  }

  assert(typeof type.type === 'string')

  const members = type.type === 'TSUnionType' ? type.types : [type]

  if (members.some(isBooleanType)) {
    return 'boolean'
  }

  return members.some((member) => EMPTY_TYPES.has(member.type))
    ? 'empty'
    : undefined
}

const isEmptyValue = (value) => {
  if (value === undefined) {
    return true
  }

  return value.type === 'Identifier'
    ? value.name === 'undefined'
    : value.raw === 'null'
}

const isBooleanValue = (value) => {
  assert(value !== undefined)

  return value.type === 'UnaryExpression'
    ? value.operator === '!'
    : typeof value.value === 'boolean'
}

const kindOfValue = (value) => {
  const initial = value?.type === 'ArrowFunctionExpression' ? value.body : value

  if (isEmptyValue(initial)) {
    return 'empty'
  }

  return isBooleanValue(initial) ? 'boolean' : undefined
}

const isUseState = (callee) => {
  assert(callee !== undefined)

  if (callee.type === 'MemberExpression') {
    return callee.object.name === 'React' && callee.property.name === 'useState'
  }

  return callee.name === 'useState'
}

const flagOfMember = (context, member) => {
  if (member.type !== 'TSPropertySignature' || member.optional) {
    return undefined
  }

  const kind = kindOfType(member.typeAnnotation?.typeAnnotation)

  return kind === undefined
    ? undefined
    : { kind, name: context.sourceCode.getText(member.key), node: member }
}

const flagOfProperty = (context, property) => {
  if (property.type !== 'Property') {
    return undefined
  }

  const kind = kindOfValue(property.value)

  return kind === undefined
    ? undefined
    : { kind, name: context.sourceCode.getText(property.key), node: property }
}

const flagOfState = (declarator, call) => {
  assert(declarator.type === 'VariableDeclarator')
  assert(call.type === 'CallExpression')

  const kind =
    kindOfType(call.typeArguments?.params[0]) ?? kindOfValue(call.arguments[0])
  const name = declarator.id.elements?.[0]?.name

  return kind === undefined || name === undefined
    ? undefined
    : { kind, name, node: declarator }
}

const functionAround = (context, node) =>
  context.sourceCode
    .getAncestors(node)
    .findLast((ancestor) => FUNCTION_TYPES.has(ancestor.type))

const reportFlag = (context, first, second) => {
  assert(first !== undefined)
  assert(first !== second)

  context.report({
    data: { first: first.name, second: second.name },
    messageId: 'flagGroup',
    node: second.node,
  })
}

// A record of data has many values that can be empty, so a record needs one boolean.
const reportRecord = (context, flagsFound) => {
  assert(Array.isArray(flagsFound))

  const [first, ...others] = flagsFound.filter((flag) => flag !== undefined)

  if (![first, ...others].some((flag) => flag?.kind === 'boolean')) {
    return
  }

  for (const flag of others) {
    reportFlag(context, first, flag)
  }
}

export default {
  create(context) {
    assert(typeof context.filename === 'string')

    if (PARSE_PATTERN.test(context.filename)) {
      return {}
    }

    const firstOf = new Map()

    const checkMembers = (members) => {
      reportRecord(
        context,
        members.map((member) => flagOfMember(context, member)),
      )
    }

    return {
      TSInterfaceBody(node) {
        checkMembers(node.body)
      },
      TSTypeLiteral(node) {
        checkMembers(node.members)
      },
      VariableDeclarator(node) {
        const call = node.init

        if (call?.type !== 'CallExpression' || !isUseState(call.callee)) {
          return
        }

        const isUntyped = call.typeArguments === undefined

        if (isUntyped && call.arguments[0]?.type === 'ObjectExpression') {
          reportRecord(
            context,
            call.arguments[0].properties.map((property) =>
              flagOfProperty(context, property),
            ),
          )
        }

        const flag = flagOfState(node, call)

        if (flag === undefined) {
          return
        }

        const owner = functionAround(context, node)
        const first = firstOf.get(owner)

        if (first === undefined) {
          firstOf.set(owner, flag)

          return
        }

        reportFlag(context, first, flag)
      },
    }
  },
  meta: {
    docs: {
      description: 'One state is one union, and not a group of flags.',
    },
    messages: {
      flagGroup:
        '`{{first}}` and `{{second}}` can hold a combination that means nothing. Write one union with one variant per state. If each combination has a meaning, disable this line and give the cause after `--`. Rule CODE-06. See docs/agents/security.md',
    },
    schema: [],
    type: 'problem',
  },
}
