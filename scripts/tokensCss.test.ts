import { tokensCss, tokensModule } from './tokensCss.ts'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { describe, expect, it } from 'vitest'

const MODULE_ID = 'virtual:tokens.css'

const sheetOf = async (server: ViteDevServer): Promise<string> => {
  const result = await server.environments.client.transformRequest(MODULE_ID)

  return result?.code ?? ''
}

describe('tokensCss', () => {
  it('writes the light theme on the root, and the dark theme for a dark system', () => {
    const css = tokensCss({
      dark: { surface: '#09090b', text: '#fafafa' },
      light: { surface: '#ffffff', text: '#18181b' },
    })

    expect(css).toBe(
      ':root{color-scheme:light dark;--surface:#ffffff;--text:#18181b}\n' +
        '@media (prefers-color-scheme:dark){:root{--surface:#09090b;--text:#fafafa}}\n',
    )
  })

  it.each([
    ['dark', { light: { surface: '#ffffff' } }],
    ['light', { dark: { surface: '#09090b' } }],
  ])('refuses a token file with no %s theme', (name, themes) => {
    expect(() => tokensCss(themes)).toThrow(
      `a11y/tokens.yaml has no ${name} theme`,
    )
  })
})

describe('tokensModule', () => {
  it('sends an edit of a color to the running dev server', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tokens-'))
    const tokensFile = join(root, 'a11y/tokens.yaml')

    await cp('a11y/tokens.yaml', tokensFile)
    await writeFile(join(root, 'main.ts'), `import '${MODULE_ID}'\n`)

    const server = await createServer({
      configFile: false,
      logLevel: 'silent',
      plugins: [tokensModule()],
      root,
      server: { middlewareMode: true, ws: false },
    })

    try {
      await server.environments.client.transformRequest('/main.ts')
      expect(await sheetOf(server)).toContain('--surface:#ffffff')

      const yaml = await readFile(tokensFile, 'utf8')

      await writeFile(
        tokensFile,
        yaml.replace("surface: '#ffffff'", "surface: '#fffffe'"),
      )

      await expect
        .poll(async () => sheetOf(server), { timeout: 2_000 })
        .toContain('--surface:#fffffe')
    } finally {
      await server.close()
      await rm(root, { force: true, recursive: true })
    }
  })
})
