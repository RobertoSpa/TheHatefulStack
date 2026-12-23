import { defineConfig } from '@playwright/test'

const PHONE_TAG = /@phone/u

export default defineConfig({
  projects: [
    {
      grepInvert: PHONE_TAG,
      name: 'desktop',
      use: { viewport: { height: 1_080, width: 1_920 } },
    },
    {
      grep: PHONE_TAG,
      name: 'phone',
      use: { viewport: { height: 844, width: 390 } },
    },
  ],
  reporter: [['list'], ['json', { outputFile: 'reports/e2e.json' }]],
  testIgnore: '**/visual.e2e.ts',
  testMatch: '**/*.e2e.{ts,js}',
  use: { deviceScaleFactor: 1, screenshot: 'on' },
  webServer: { command: 'pnpm build:dist && pnpm preview', port: 4_173 },
})
