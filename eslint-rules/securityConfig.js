import noFlagGroup from './noFlagGroup.js'
import noUnsanitized from 'eslint-plugin-no-unsanitized'
import security from 'eslint-plugin-security'

const SECURITY = 'See docs/agents/security.md'

const parseSinks = [
  {
    message: `Input is parsed in one place. Move this call to src/shared/parse/ and return a typed value. Rule CODE-01. ${SECURITY}`,
    selector:
      'CallExpression[callee.object.name="JSON"][callee.property.name="parse"]',
  },
  {
    message: `Input is parsed in one place. Move this call to src/shared/parse/ and return a typed value. Rule CODE-01. ${SECURITY}`,
    selector: 'NewExpression[callee.name="URLSearchParams"]',
  },
  {
    message: `A response is parsed in one place. Move this call to src/shared/parse/ and return a typed value. Rule CODE-01. ${SECURITY}`,
    selector:
      'CallExpression[callee.property.name=/^(json|text|formData)$/][callee.object.type!="Identifier"]',
  },
]

const htmlSinks = [
  {
    message: `dangerouslySetInnerHTML takes only the value of the sanitize function in src/shared/sanitize/. Rule CODE-03. ${SECURITY}`,
    selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
  },
]

const typeHoles = [
  {
    message: `unknown is a hole in the type proof. Parse the value into a named type. Rule CODE-05. ${SECURITY}`,
    selector: 'TSUnknownKeyword',
  },
]

export const securitySinks = [...parseSinks, ...htmlSinks, ...typeHoles]

// A rule of its own, so no list of no-restricted-syntax can drop it.
const ENVIRONMENT = 'env'

// import.meta.url and import.meta.glob stay. An alias or a destructure hides the read, so it is one too.
const readsEnvironment = (parent) => {
  if (parent.type !== 'MemberExpression') {
    return true
  }

  if (parent.computed) {
    return (
      parent.property.type !== 'Literal' ||
      parent.property.value === ENVIRONMENT
    )
  }

  return parent.property.name === ENVIRONMENT
}

const noImportMetaEnvironment = {
  create: (context) => ({
    'MetaProperty[meta.name="import"][property.name="meta"]': (node) => {
      if (readsEnvironment(node.parent)) {
        context.report({ messageId: 'read', node })
      }
    },
  }),
  meta: {
    messages: {
      read: `Vite gives each variable as an unchecked string. Read import.meta.env one time in src/shared/parse/ and use the typed value. Rule CODE-01. ${SECURITY}`,
    },
    schema: [],
    type: 'problem',
  },
}

export const securityBlocks = [
  {
    files: ['**/*.{js,cjs,mjs,ts,tsx}'],
    plugins: { 'no-unsanitized': noUnsanitized, security },
    rules: {
      ...security.configs.recommended.rules,
      'no-unsanitized/method': 'error',
      'no-unsanitized/property': 'error',
      'security/detect-object-injection': 'off',
    },
  },
  {
    files: ['scripts/**', 'e2e/**', 'eslint-rules/**'],
    rules: {
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-non-literal-regexp': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.{test,spec,integration}.{ts,tsx}'],
    plugins: { state: { rules: { 'no-flag-group': noFlagGroup } } },
    rules: { 'state/no-flag-group': 'error' },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    ignores: ['src/shared/parse/**'],
    plugins: {
      parse: { rules: { 'no-import-meta-env': noImportMetaEnvironment } },
    },
    rules: { 'parse/no-import-meta-env': 'error' },
  },
]
