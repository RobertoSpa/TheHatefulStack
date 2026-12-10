import base from './vite.config.ts'
import assert from 'node:assert'
import { defineConfig } from 'vitest/config'

// The Stryker Vitest runner does not support browser mode, so only the Node project runs.
const SERVER = 'server'
const projects = base.test?.projects ?? []

assert(projects.length === 3, 'vite.config.ts holds three projects')

const isServer = (project: (typeof projects)[number]): boolean =>
  typeof project === 'object' &&
  'test' in project &&
  project.test?.name === SERVER

const unitProjects = projects.filter(isServer)

assert(unitProjects.length === 1, 'the one unit project is server')

export default defineConfig({
  ...base,
  test: { ...base.test, projects: unitProjects },
})
