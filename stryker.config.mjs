export default {
  coverageAnalysis: 'perTest',
  ignoreStatic: true,
  mutate: [
    'src/**/*.ts',
    '!src/**/*.{test,spec}.ts',
    '!src/**/*.integration.ts',
  ],
  packageManager: 'pnpm',
  plugins: ['@stryker-mutator/vitest-runner'],
  reporters: ['progress', 'clear-text', 'html', 'json'],
  tempDirName: '.stryker-tmp',
  testRunner: 'vitest',
  thresholds: {
    // The full pnpm test:mutation of the template scored 72.31 on 2026-12-30. A clone writes its own score here.
    break: 72.3,
    high: 80,
    low: 70,
  },
  timeoutFactor: 2,
  timeoutMS: 15_000,
  vitest: {
    configFile: 'vitest.stryker.config.ts',
  },
}
