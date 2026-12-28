import config from '../eslint.config.js'
import { allowSignInLibraries } from './resilienceConfig.js'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const RULE = 'no-restricted-syntax'
const SETUP = 'src/features/auth/setup.ts'
const SETUP_IN_INFRASTRUCTURE = 'src/shared/infrastructure/auth.ts'
const SETUP_IN_UI = 'src/shared/ui/auth.tsx'
const NEIGHBOR = 'src/features/auth/neighbor.ts'

const FETCH = "export const load = () => fetch('/session')\n"
const RETRY = 'export const options = { retryCount: 3 }\n'
const THROW = "export const stop = () => {\n  throw new Error('stop')\n}\n"
const MESSAGE =
  "export const isStop = (error: Error) => error.message === 'stop'\n"

const LISTED = [SETUP, SETUP_IN_INFRASTRUCTURE, SETUP_IN_UI].map((file) => ({
  package: '@vendor/sign-in',
  setup_file: file,
}))

const eslintOf = (libraries) =>
  new ESLint({
    baseConfig: allowSignInLibraries(config, libraries),
    overrideConfig: {
      languageOptions: {
        parserOptions: {
          project: false,
          projectService: {
            allowDefaultProject: [
              SETUP,
              SETUP_IN_INFRASTRUCTURE,
              SETUP_IN_UI,
              NEIGHBOR,
            ],
          },
        },
      },
    },
    overrideConfigFile: true,
  })

const listed = eslintOf(LISTED)
const empty = eslintOf([])

const messagesOf = async (eslint, source, filePath) => {
  const results = await eslint.lintText(source, { filePath })

  return results
    .flatMap((result) => result.messages)
    .filter((message) => message.fatal || message.ruleId === RULE)
    .map((message) => message.message)
}

describe('allowSignInLibraries', { timeout: 30_000 }, () => {
  it.each([
    ['a retry option in a feature', RETRY, SETUP],
    ['a fetch in a feature', FETCH, SETUP],
    ['a retry option in infrastructure', RETRY, SETUP_IN_INFRASTRUCTURE],
    ['a retry option in the UI folder', RETRY, SETUP_IN_UI],
  ])('accepts %s from a listed setup file', async (_name, source, file) => {
    expect(await messagesOf(listed, source, file)).toStrictEqual([])
  })

  it.each([
    ['a throw in a feature', THROW, SETUP, 'Rule ERR-01'],
    [
      'a branch on a message in infrastructure',
      MESSAGE,
      SETUP_IN_INFRASTRUCTURE,
      'Rule ERR-08',
    ],
  ])(
    'refuses %s from a listed setup file',
    async (_name, source, file, rule) => {
      expect(await messagesOf(listed, source, file)).toStrictEqual([
        expect.stringContaining(rule),
      ])
    },
  )

  it.each([
    ['a fetch', FETCH],
    ['a retry option', RETRY],
  ])('refuses %s in the file next to a setup file', async (_name, source) => {
    expect(await messagesOf(listed, source, NEIGHBOR)).toStrictEqual([
      expect.stringContaining('Rule'),
    ])
  })

  it.each([
    ['a fetch', FETCH],
    ['a retry option', RETRY],
  ])('refuses %s when the list is empty', async (_name, source) => {
    expect(await messagesOf(empty, source, SETUP)).toStrictEqual([
      expect.stringContaining('NET-02'),
    ])
  })
})
