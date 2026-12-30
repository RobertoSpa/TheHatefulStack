import { type Execution, readYaml } from './io.ts'
import assert from 'node:assert'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { type BuildEnvironmentOptions } from 'vite'

type BuildSettings = {
  env: Record<string, string>
  inline_max_bytes: number
  sourcemap: string
  target: string
}

// The file that holds the key build.
const SETTINGS_PATH = 'bundle/policy.yaml'
const VITE = 'node_modules/vite/bin/vite.js'
const BUILD_BYTES_MAX = 64 * 1_024 * 1_024

export const BUILD_NOT_STARTED_STATUS = 127

const readSettings = (path: string): BuildSettings => {
  assert(path.endsWith(SETTINGS_PATH))

  const { build } = readYaml<{ build: BuildSettings }>(path)

  assert(typeof build === 'object')

  return build
}

// The env of each build is build.env and the path.
export const bundleBuildEnvironment = (): Record<string, string> => {
  const { env } = readSettings(SETTINGS_PATH)

  assert(typeof env === 'object')
  assert(Object.keys(env).length > 0)

  return env
}

// Vite gets each number of its build block from the settings file, from any start folder.
export const bundleBuild = (): BuildEnvironmentOptions => {
  const build = readSettings(join(import.meta.dirname, '..', SETTINGS_PATH))

  assert(build.target.length > 0)
  assert(Number.isInteger(build.inline_max_bytes))

  return {
    assetsInlineLimit: build.inline_max_bytes,
    manifest: true,
    // Each browser of build.target has modulepreload.
    modulePreload: { polyfill: false },
    rolldownOptions: {
      onLog: (level, log, handler) => {
        if (level === 'warn') {
          handler('error', log)
        } else {
          handler(level, log)
        }
      },
    },
    sourcemap: build.sourcemap === 'hidden' ? 'hidden' : true,
    target: build.target,
  }
}

// The one vite build of the pipelines.
export const viteBuild = (
  folder: string,
  outDirectory: string,
  environment: Record<string, string>,
): Execution => {
  assert(folder.length > 0)
  assert(outDirectory.length > 0)
  assert(Object.keys(environment).length > 0)

  const result = spawnSync(
    process.execPath,
    [
      join(folder, VITE),
      'build',
      '--mode',
      'production',
      '--outDir',
      outDirectory,
      '--emptyOutDir',
      '--logLevel',
      'warn',
    ],
    {
      cwd: folder,
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', ...environment },
      maxBuffer: BUILD_BYTES_MAX,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  if (result.error !== undefined) {
    return {
      output: `vite build did not start: ${result.error.message}`,
      status: BUILD_NOT_STARTED_STATUS,
      stdout: '',
    }
  }

  assert(result.status !== null, 'vite build ended by a signal')

  return {
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
    stdout: result.stdout,
  }
}
