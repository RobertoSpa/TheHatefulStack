import assert from 'node:assert'

const FETCH_NAMES = new Set(['fetch', 'fetchLike'])
const GLOBAL_OBJECTS = new Set(['globalThis', 'self', 'window'])
const OPTIONS_INDEX = 1
const SCOPES_MAX = 1_000

const calleeNameOf = (callee) => {
  if (callee.type === 'Identifier') {
    return callee.name
  }

  if (callee.type !== 'MemberExpression' || callee.computed) {
    return undefined
  }

  if (GLOBAL_OBJECTS.has(callee.object.name)) {
    return callee.property.name
  }

  return undefined
}

const isTimeoutCall = (value) => {
  assert(value !== undefined)

  if (value.type !== 'CallExpression') {
    return false
  }

  const { callee } = value

  return (
    callee.type === 'MemberExpression' &&
    callee.object.name === 'AbortSignal' &&
    callee.property.name === 'timeout'
  )
}

const hasTimeoutSignal = (options) => {
  assert(options.type === 'ObjectExpression')

  const signal = options.properties.find(
    (property) =>
      property.type === 'Property' && property.key.name === 'signal',
  )

  return signal !== undefined && isTimeoutCall(signal.value)
}

// A thin wrapper passes on the options that its own caller gave.
const isParameter = (scopeStart, name) => {
  assert(name.length > 0)

  let scope = scopeStart

  for (let depth = 0; scope !== null && depth < SCOPES_MAX; depth += 1) {
    const variable = scope.set.get(name)

    if (variable !== undefined) {
      return variable.defs[0]?.type === 'Parameter'
    }

    scope = scope.upper
  }

  return false
}

const optionsPass = (context, node, options) => {
  if (options === undefined) {
    return false
  }

  if (options.type === 'ObjectExpression') {
    return hasTimeoutSignal(options)
  }

  if (options.type === 'Identifier') {
    return isParameter(context.sourceCode.getScope(node), options.name)
  }

  return false
}

export default {
  create(context) {
    return {
      CallExpression(node) {
        assert(node.type === 'CallExpression')

        if (!FETCH_NAMES.has(calleeNameOf(node.callee))) {
          return
        }

        if (optionsPass(context, node, node.arguments[OPTIONS_INDEX])) {
          return
        }

        context.report({ messageId: 'missingTimeout', node })
      },
    }
  },
  meta: {
    docs: {
      description: 'Each call of fetch passes a timeout signal.',
    },
    messages: {
      missingTimeout:
        'This call of fetch passes no AbortSignal.timeout as its signal. A call with no timeout keeps a connection open until the user closes the tab. Rule NET-01. See docs/agents/resilience.md',
    },
    schema: [],
    type: 'problem',
  },
}
