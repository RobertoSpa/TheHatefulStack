import { convexProblems, folderProblems } from './convexChecks.ts'
import { describe, expect, it } from 'vitest'

const CONVEX = {
  anon_callable: [],
  functions: 'convex',
  guard: 'convex/access.ts',
}
const GUARD = [
  "import { type QueryCtx } from './_generated/server'",
  'export async function requireUser(ctx: QueryCtx) {',
  '  const identity = await ctx.auth.getUserIdentity()',
  "  if (identity === null) { throw new Error('Unauthorized') }",
  '  return identity',
  '}',
].join('\n')
const SEND = [
  "import { mutation } from './_generated/server'",
  "import { requireUser } from './access'",
  'export const send = mutation({',
  '  args: {},',
  '  handler: async (ctx) => { await requireUser(ctx) },',
  '})',
].join('\n')
const SEND_TEST = [
  "import { api } from './_generated/api'",
  "import { convexTest } from 'convex-test'",
  "test('refuses', async () => {",
  '  const t = convexTest(schema, modules)',
  '  await expect(t.mutation(api.messages.send)).rejects.toThrowError()',
  '})',
].join('\n')
const NO_GUARD =
  'convex/messages.ts exposes messages:send, and its handler does not call the guard. Do: Call and await a function of convex/access.ts in the first statements of the handler, or add messages:send to data.convex.anon_callable. Rule DATA-09.'
const NO_TEST =
  'no test file calls messages:send with no caller. Do: Write a convex-test test that calls messages:send with no withIdentity. Rule DATA-11.'

describe('folderProblems', () => {
  it.each([
    ['no convex.json', 'convex', undefined],
    ['no functions field', 'convex', '{ "node": {} }'],
    ['the same folder', 'src/convex', '{ "functions": "src/convex/" }'],
  ])('gives no problem for %s', (_, functions, config) => {
    expect(folderProblems({ ...CONVEX, functions }, config)).toStrictEqual([])
  })

  it('refuses a folder that Convex does not deploy', () => {
    expect(
      folderProblems(CONVEX, '{ "functions": "src/convex/" }'),
    ).toStrictEqual([
      'data.convex.functions is convex, and Convex deploys src/convex. Do: Set data.convex.functions to src/convex in exposure/policy.yaml. Rule DATA-09.',
    ])
  })

  it('refuses a convex.json that does not parse', () => {
    expect(folderProblems(CONVEX, '{')).toStrictEqual([
      'convex.json is not JSON. Do: Correct the syntax of convex.json. Rule DATA-09.',
    ])
  })
})

describe('convexProblems, the guard of each public function', () => {
  it('gives no problem for a guarded function with a test', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', SEND],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it.each([
    [
      'no guard call',
      "import { mutation } from './_generated/server'\nexport const send = mutation({ handler: async (ctx) => { await ctx.db.insert('m', {}) } })",
    ],
    [
      'a function that is not in an object',
      "import { query } from './_generated/server'\nexport const send = query(async (ctx) => 1)",
    ],
    [
      'an alias of the constructor',
      "import { action as publicAction } from './_generated/server'\nexport const send = publicAction({ handler: async (ctx) => 1 })",
    ],
    [
      'an untyped constructor',
      "import { queryGeneric } from 'convex/server'\nexport const send = queryGeneric({ handler: async (ctx) => 1 })",
    ],
    [
      'an export list',
      "import { query } from './_generated/server'\nconst list = query({ handler: async (ctx) => 1 })\nexport { list as send }",
    ],
    [
      'a guard in an if body',
      "import { query } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = query({ handler: async (ctx) => { if (x) { await requireUser(ctx) } } })",
    ],
    [
      'a guard after a return',
      "import { query } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = query({ handler: async (ctx) => { return 1; await requireUser(ctx) } })",
    ],
    [
      'a guard that a condition can skip',
      "import { query } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = query({ handler: async (ctx) => { open || (await requireUser(ctx)) } })",
    ],
    [
      'a function with the name of the guard from a different file',
      "import { query } from './_generated/server'\nimport { requireUser } from './users'\nexport const send = query({ handler: async (ctx) => { await requireUser(ctx) } })",
    ],
    [
      'a guard after an if that returns',
      "import { query } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = query({ handler: async (ctx, { preview }) => { if (preview) { return 1 } await requireUser(ctx) } })",
    ],
    [
      'a constructor behind a condition',
      "import { query } from './_generated/server'\nexport const send = DEBUG && query({ handler: async (ctx) => 1 })",
    ],
    [
      'a constructor in a global call',
      "import { query } from './_generated/server'\nexport const send = Object.assign(query({ handler: async (ctx) => 1 }), {})",
    ],
    ['a function of a library', 'export const { send } = setupLibrary({})'],
    [
      'a constructor of a library',
      "import { builder } from 'library'\nexport const send = builder({ handler: async (ctx) => 1 })",
    ],
    [
      'a member of a library object',
      "import { library } from 'library'\nexport const send = library.send",
    ],
    [
      'a handler that is not in the file',
      "import { query } from './_generated/server'\nimport { handler } from 'library'\nexport const send = query({ handler })",
    ],
  ])('names a function with %s', (_, text) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', text],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([NO_GUARD])
  })

  it.each([
    [
      'a boolean guard in a condition',
      'if (!(await requireUser(ctx))) { x() }',
    ],
    [
      'a boolean guard whose if returns',
      'if (!(await requireUser(ctx))) { return null } return 1',
    ],
    [
      'a guard after a callback that returns',
      'const f = () => { return 1 }; await requireUser(ctx); return f()',
    ],
    ['a guard with a value', 'const { name } = await requireUser(ctx)'],
    ['a guard with a row id', 'await requireUser(ctx, id)'],
    ['a guard after a different statement', 'log(); await requireUser(ctx)'],
    ['a guard in a member read', 'const x = (await requireUser(ctx)).subject'],
  ])('accepts %s', (_, body) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/messages.ts',
          `import { query } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = query({ handler: async (ctx, { id }) => { ${body} } })`,
        ],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it.each([
    ['a method', 'async handler(ctx) { await Access.requireUser(ctx) }'],
    ['an arrow', 'handler: async (ctx) => { await Access.requireUser(ctx) }'],
    ['a name of the file', 'handler: run'],
  ])('reads a handler that is %s', (_, handler) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/messages.ts',
          `import { query } from './_generated/server'\nimport * as Access from './access.ts'\nasync function run(ctx) { await Access.requireUser(ctx) }\nexport const send = query({ ${handler} })`,
        ],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it('reads a handler from the index file of a folder', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/messages.ts',
          "import { mutation } from './_generated/server'\nimport { run } from './model'\nexport const send = mutation({ handler: run })",
        ],
        [
          'convex/model/index.ts',
          "import { requireUser } from '../access'\nexport const run = async (ctx) => { await requireUser(ctx) }",
        ],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it.each([
    { functions: 'convex/', guard: './convex/access.ts' },
    { functions: './convex', guard: 'convex/access.ts' },
  ])('reads the same files for %o', (paths) => {
    expect(
      convexProblems({ anon_callable: [], ...paths }, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', SEND],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it('gives no problem for each export that is not a public function', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/tools.ts',
          [
            "import { internalMutation, internalQuery } from './_generated/server'",
            "import { cronJobs } from 'convex/server'",
            "import { v } from 'convex/values'",
            'export const add = internalMutation({ handler: async (ctx) => 1 })',
            'export const list = internalQuery({ handler: async (ctx) => 1 })',
            'export const FIELDS = { name: v.string() }',
            'export const name = v.string()',
            'export const ROWS_MAX = 1_000 * 2',
            "export const GENRES = ['a'] as const",
            'export const limit = Number.MAX_SAFE_INTEGER',
            'export const helper = async (ctx) => 1',
            'export type Row = { id: string }',
            'export class Store {}',
            'export const store = new Store()',
            'const crons = cronJobs()',
            'export default crons',
          ].join('\n'),
        ],
      ]),
    ).toStrictEqual([])
  })

  it.each([
    'convex/_generated/server.js',
    'convex/schema.ts',
    'convex/auth.config.ts',
    'convex/messages.spec.ts',
    'convex/.draft.ts',
    'convex/#draft.ts',
    'convex/my draft.ts',
    'convex/notes.md',
  ])('does not read %s, which Convex does not deploy', (path) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [path, 'export const { send } = setupLibrary({})'],
      ]),
    ).toStrictEqual([])
  })

  it('names a default export and a file in a folder as Convex names them', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/foo/list.ts',
          "import { query } from '../_generated/server'\nexport default query({ handler: async (ctx) => 1 })",
        ],
      ]),
    ).toStrictEqual([
      'convex/foo/list.ts exposes foo/list:default, and its handler does not call the guard. Do: Call and await a function of convex/access.ts in the first statements of the handler, or add foo/list:default to data.convex.anon_callable. Rule DATA-09.',
      'no test file calls foo/list:default with no caller. Do: Write a convex-test test that calls foo/list:default with no withIdentity. Rule DATA-11.',
    ])
  })

  it('reads a function that a file sends forward', () => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['model/list:list'] }, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', "export { list as send } from './model/list'"],
        [
          'convex/model/list.ts',
          "import { query } from '../_generated/server'\nconst hidden = query({ handler: async (ctx) => 1 })\nexport { hidden as list }",
        ],
        [
          'convex/messages.test.ts',
          `${SEND_TEST}\nawait convexTest().query(api.model.list.list)`,
        ],
      ]),
    ).toStrictEqual([NO_GUARD])
  })

  it('names an export of each name of a different file', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', "export * from 'library'"],
      ]),
    ).toStrictEqual([
      'convex/messages.ts exposes messages:*, and its handler does not call the guard. Do: Call and await a function of convex/access.ts in the first statements of the handler, or add messages:* to data.convex.anon_callable. Rule DATA-09.',
      'no test file calls messages:* with no caller. Do: Write a convex-test test that calls messages:* with no withIdentity. Rule DATA-11.',
    ])
  })
})

describe('convexProblems, a file that does not parse', () => {
  it('names the file and reads no function', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', 'export const x = ('],
      ]),
    ).toStrictEqual([
      'convex/messages.ts does not parse, so the gate cannot read its functions. Do: Correct the syntax of convex/messages.ts. Rule DATA-09.',
    ])
  })
})

describe('convexProblems, the list of the policy', () => {
  it('accepts a listed function with no guard', () => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['messages:send'] }, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', 'export const { send } = setupLibrary({})'],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })

  it('refuses a listed function with no test', () => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['messages:send'] }, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', 'export const { send } = setupLibrary({})'],
      ]),
    ).toStrictEqual([NO_TEST])
  })

  it('refuses a name of the list that no file exposes', () => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['messages:gone'] }, [
        ['convex/access.ts', GUARD],
      ]),
    ).toStrictEqual([
      'data.convex.anon_callable names messages:gone, and no file exposes it. Do: Remove messages:gone from data.convex.anon_callable. Rule DATA-09.',
    ])
  })
})

describe('convexProblems, the caller of the guard', () => {
  it('refuses a missing guard file', () => {
    expect(convexProblems(CONVEX, [])).toStrictEqual([
      'data.convex.guard names convex/access.ts, and the folder convex holds no such file. Do: Create convex/access.ts with a function that reads ctx.auth.getUserIdentity(). Rule DATA-10.',
    ])
  })

  it('refuses a guard that gets an identifier and not the context', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        [
          'convex/messages.ts',
          "import { mutation } from './_generated/server'\nimport { requireUser } from './access'\nexport const send = mutation({ handler: async (ctx, { userId }) => { await requireUser(userId) } })",
        ],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([
      'messages:send calls requireUser, and the first argument is not the context of the handler. Do: Give the context of messages:send to requireUser as its first argument. Rule DATA-10.',
    ])
  })

  it('refuses a guard call with no await', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', SEND.replace('await ', '')],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([NO_GUARD])
  })

  it('refuses a guard that does not read the authentication context', () => {
    expect(
      convexProblems(CONVEX, [
        [
          'convex/access.ts',
          'export const requireUser = async (ctx, email) => { if (!email) { throw new Error() } }',
        ],
        ['convex/messages.ts', SEND],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([
      'convex/access.ts exports requireUser, and it does not read the caller from the authentication context. Do: Read the caller with ctx.auth.getUserIdentity() in requireUser. Rule DATA-10.',
    ])
  })

  it.each([
    [
      'getAuthUserId of Convex Auth',
      "import { getAuthUserId } from '@convex-dev/auth/server'\nexport const requireUser = async (ctx) => { if ((await getAuthUserId(ctx)) === null) { throw new Error() } }",
    ],
    [
      'a second function of the guard file',
      'async function load(ctx) { return ctx.auth.getUserIdentity() }\nexport async function requireUser(ctx) { const user = await load(ctx); if (user === null) { throw new Error() } }',
    ],
  ])('accepts a guard that reads the caller with %s', (_, guard) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', guard],
        ['convex/messages.ts', SEND],
        ['convex/messages.test.ts', SEND_TEST],
      ]),
    ).toStrictEqual([])
  })
})

describe('convexProblems, the test with no caller', () => {
  it.each([
    ['no call', ''],
    [
      'a call with a caller',
      "const t = convexTest(schema).withIdentity({ name: 'Sarah' })\nawait t.mutation(api.messages.send)",
    ],
    [
      'a call with a caller from a second name',
      "const t = convexTest(schema)\nconst asSarah = t.withIdentity({ name: 'Sarah' })\nawait asSarah.mutation(api.messages.send)",
    ],
    [
      'a call of an internal function',
      'const t = convexTest(schema)\nawait t.mutation(internal.messages.send)',
    ],
    [
      'a call of a different function',
      'const t = convexTest(schema)\nawait t.mutation(api.messages.list)',
    ],
    [
      'a call of an object that is not convex-test',
      'const t = client()\nawait t.mutation(api.messages.send)',
    ],
    [
      'a helper that gives a caller',
      'const start = () => convexTest(schema).withIdentity({})\nconst t = start()\nawait t.mutation(api.messages.send)',
    ],
  ])('names a function whose test has %s', (_, body) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', SEND],
        [
          'convex/messages.test.ts',
          `import { api, internal } from './_generated/api'\nimport { convexTest } from 'convex-test'\n${body}`,
        ],
      ]),
    ).toStrictEqual([NO_TEST])
  })

  it.each([
    ['a chain', 'await convexTest(schema).mutation(api.messages.send)'],
    [
      'request metadata',
      "const t = convexTest(schema).withRequestMetadata({ ip: '203.0.113.7' })\nawait t.mutation(api.messages.send)",
    ],
    [
      'a helper of a different file',
      'const t = initConvexTest()\nawait t.mutation(api.messages.send)',
    ],
    [
      'a name that a different test gives to a caller',
      "test('a', async () => { const t = convexTest().withIdentity({}) })\ntest('b', async () => { const t = convexTest()\nawait t.mutation(api.messages.send) })",
    ],
  ])('accepts a call with no caller through %s', (_, body) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/messages.ts', SEND],
        [
          'convex/test.setup.ts',
          "import { convexTest } from 'convex-test'\nexport function initConvexTest() { const t = convexTest(); return t }",
        ],
        [
          'convex/messages.test.ts',
          `import { api } from './_generated/api'\nimport { convexTest } from 'convex-test'\nimport { initConvexTest } from './test.setup'\n${body}`,
        ],
      ]),
    ).toStrictEqual([])
  })
})

describe('convexProblems, the routes of http.ts', () => {
  const routeOf = (handler: string) =>
    [
      "import { httpRouter } from 'convex/server'",
      "import { httpAction } from './_generated/server'",
      "import { requireUser } from './access'",
      "import { postMessage } from './messages'",
      'const http = httpRouter()',
      `http.route({ path: '/post', method: 'POST', handler: ${handler} })`,
      'export default http',
    ].join('\n')
  const ROUTE_TEST = [
    "import { convexTest } from 'convex-test'",
    "test('refuses', async () => {",
    '  const t = convexTest(schema, modules)',
    "  const response = await t.fetch('/post?draft=1', { method: 'POST' })",
    '  expect(response.status).toBe(401)',
    '})',
  ].join('\n')
  const NO_ROUTE_TEST =
    'no test file calls POST /post with no caller. Do: Write a convex-test test that calls POST /post with no withIdentity. Rule DATA-11.'

  it.each([
    [
      'in the file',
      'httpAction(async (ctx, request) => { await requireUser(ctx) })',
      '',
    ],
    [
      'of a different file',
      'postMessage',
      "import { httpAction } from './_generated/server'\nimport { requireUser } from './access'\nexport const postMessage = httpAction(async (ctx) => { await requireUser(ctx) })",
    ],
  ])('accepts a guarded handler %s', (_, handler, messages) => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/http.ts', routeOf(handler)],
        ['convex/messages.ts', messages],
        ['convex/http.test.ts', ROUTE_TEST],
      ]),
    ).toStrictEqual([])
  })

  it('names a route with no guard and no test', () => {
    expect(
      convexProblems(CONVEX, [
        ['convex/access.ts', GUARD],
        ['convex/http.ts', routeOf('httpAction(async () => new Response())')],
      ]),
    ).toStrictEqual([
      'convex/http.ts exposes POST /post, and its handler does not call the guard. Do: Call and await a function of convex/access.ts in the first statements of the handler, or add POST /post to data.convex.anon_callable. Rule DATA-09.',
      NO_ROUTE_TEST,
    ])
  })

  it.each([
    ['a different method', "t.fetch('/post')"],
    ['a different path', "t.fetch('/other', { method: 'POST' })"],
    [
      'an Authorization header',
      "t.fetch('/post', { headers: { Authorization: 'Bearer x' }, method: 'POST' })",
    ],
    ['a caller', "t.withIdentity({}).fetch('/post', { method: 'POST' })"],
  ])('names a route whose test has %s', (_, call) => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['POST /post'] }, [
        ['convex/access.ts', GUARD],
        ['convex/http.ts', routeOf('httpAction(async () => new Response())')],
        [
          'convex/http.test.ts',
          `import { convexTest } from 'convex-test'\nconst t = convexTest()\nawait ${call}`,
        ],
      ]),
    ).toStrictEqual([NO_ROUTE_TEST])
  })

  it.each([
    [
      'a router of a different file',
      "import http from './router'\nexport default http",
      "import { httpRouter } from 'convex/server'\nimport { httpAction } from './_generated/server'\nconst http = httpRouter()\nhttp.route({ path: '/post', method: 'POST', handler: httpAction(async () => new Response()) })\nexport default http",
    ],
    [
      'a helper that gets the router',
      "import { httpRouter } from 'convex/server'\nimport { addRoutes } from './router'\nconst http = httpRouter()\naddRoutes(http)\nexport default http",
      "import { httpAction } from './_generated/server'\nexport const addRoutes = (router) => { router.route({ path: '/post', method: 'POST', handler: httpAction(async () => new Response()) }) }",
    ],
    [
      'a constant for the path and the method',
      "import { httpRouter } from 'convex/server'\nimport { PATH } from './router'\nimport { httpAction } from './_generated/server'\nconst METHOD = 'POST'\nconst http = httpRouter()\nhttp.route({ path: PATH, method: METHOD, handler: httpAction(async () => new Response()) })\nexport default http",
      "export const PATH = '/post'",
    ],
  ])('reads a route from %s', (_, httpText, routerText) => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['POST /post'] }, [
        ['convex/access.ts', GUARD],
        ['convex/http.ts', httpText],
        ['convex/router.ts', routerText],
      ]),
    ).toStrictEqual([NO_ROUTE_TEST])
  })

  it('counts a path below a path prefix', () => {
    expect(
      convexProblems({ ...CONVEX, anon_callable: ['GET /files/*'] }, [
        ['convex/access.ts', GUARD],
        [
          'convex/http.ts',
          "import { httpRouter } from 'convex/server'\nimport { httpAction } from './_generated/server'\nconst http = httpRouter()\nhttp.route({ pathPrefix: '/files/', method: 'GET', handler: httpAction(async () => new Response()) })\nexport default http",
        ],
        [
          'convex/http.test.ts',
          "import { convexTest } from 'convex-test'\nconst t = convexTest()\nawait t.fetch('/files/a')",
        ],
      ]),
    ).toStrictEqual([])
  })
})
