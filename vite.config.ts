import { bundleBuild } from './scripts/build.ts'
import { bundleModules } from './scripts/bundle/viteBuild.ts'
import { exposurePreview } from './scripts/exposure/previewAdapter.ts'
import { tokensModule } from './scripts/tokensCss.ts'
import { secretNameOf } from './src/shared/parse/environment.ts'
import babel from '@rolldown/plugin-babel'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Vite puts each VITE_ variable into the bundle, so a secret name stops the build.
const refuseShippedSecret = (): Plugin => ({
  config: (_config, { mode }) => {
    const secretName = secretNameOf(
      Object.keys(loadEnv(mode, process.cwd(), 'VITE_')),
    )

    if (secretName !== undefined) {
      throw new Error(
        `the variable ${secretName} is a secret, and Vite ships each VITE_ variable to the browser`,
      )
    }
  },
  name: 'refuse-shipped-secret',
})

// A Stryker mutant that hides an element must fail fast, not wait for the test limit.
const BROWSER_WAIT_MS = 1_000

export default defineConfig({
  build: bundleBuild(),
  plugins: [
    react(),
    babel({
      presets: [
        reactCompilerPreset({
          compilationMode: 'infer',
          panicThreshold: 'none',
        }),
      ],
    }),
    tokensModule(),
    bundleModules(),
    refuseShippedSecret(),
    exposurePreview(),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    expect: { requireAssertions: true },
    maxConcurrency: 13,
    passWithNoTests: true,
    projects: [
      {
        extends: './vite.config.ts',
        test: {
          browser: {
            enabled: true,
            instances: [{ browser: 'chromium', headless: true }],
            provider: playwright({ actionTimeout: BROWSER_WAIT_MS }),
          },
          expect: { poll: { timeout: BROWSER_WAIT_MS } },
          include: ['src/**/*.{test,spec}.tsx'],
          name: 'client',
          setupFiles: ['./vitest.setup.browser.ts'],
        },
      },
      {
        extends: './vite.config.ts',
        test: {
          environment: 'node',
          include: [
            'src/**/*.{test,spec}.ts',
            'scripts/**/*.{test,spec}.ts',
            'eslint-rules/**/*.{test,spec}.js',
          ],
          name: 'server',
          setupFiles: ['./vitest.setup.ts'],
        },
      },
      {
        extends: './vite.config.ts',
        test: {
          environment: 'node',
          include: ['src/shared/infrastructure/**/*.integration.ts'],
          name: 'integration',
        },
      },
    ],
  },
})
