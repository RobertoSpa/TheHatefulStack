import { readYaml } from '../io.ts'
import { type Tokens } from './tokensChecks.ts'
import assert from 'node:assert'
import { isAbsolute, resolve } from 'node:path'
import { type Plugin } from 'vite'

const TOKENS_FILE = 'a11y/tokens.yaml'
const MODULE_ID = 'virtual:tokens.css'
const RESOLVED_ID = `\0${MODULE_ID}`

const declarationsOf = (themes: Tokens['themes'], name: string): string => {
  const theme = themes[name]

  assert(theme !== undefined, `${TOKENS_FILE} has no ${name} theme`)

  return Object.entries(theme)
    .map(([token, color]) => `--${token}:${color}`)
    .join(';')
}

// Rule COLOR-01. Each color gets to the CSS from the token file, and no CSS file holds a literal.
export const tokensCss = (themes: Tokens['themes']): string =>
  `:root{color-scheme:light dark;${declarationsOf(themes, 'light')}}\n` +
  `@media (prefers-color-scheme:dark){:root{${declarationsOf(themes, 'dark')}}}\n`

export const tokensModule = (): Plugin => {
  let tokensPath = resolve(TOKENS_FILE)

  return {
    configResolved({ root }) {
      tokensPath = resolve(root, TOKENS_FILE)

      assert(isAbsolute(tokensPath))
    },
    load(id) {
      if (id === RESOLVED_ID) {
        this.addWatchFile(tokensPath)

        return tokensCss(readYaml<Tokens>(tokensPath).themes)
      }

      return null
    },
    name: 'tokens-css',
    resolveId(id) {
      if (id === MODULE_ID) {
        return RESOLVED_ID
      }

      return null
    },
  }
}
