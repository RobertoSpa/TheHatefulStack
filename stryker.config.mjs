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
    // A start value. README step first-module-has-logic raises it to the real score.
    break: 60,
    high: 80,
    low: 70,
  },
  timeoutFactor: 2,
  timeoutMS: 15_000,
  vitest: {
    configFile: 'vitest.stryker.config.ts',
  },
}
