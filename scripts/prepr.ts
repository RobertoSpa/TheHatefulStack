import { execute } from './io.ts'
import { POLICY_PATHS } from './policies.ts'
import assert from 'node:assert'
import { spawnSync } from 'node:child_process'

const STEPS = [
  // The write goes first, because the bundle gate reads the limits that it writes.
  'pnpm bundle:write',
  'pnpm build:dist',
  'mise exec -- pnpm limits',
  'mise exec -- pnpm security',
  'pnpm a11y',
  // Only CI runs the slow gates, which are fault, lab, output, and probe.
  'pnpm resilience policy routes',
  'pnpm bundle',
  'pnpm timing policy',
  'pnpm exposure policy data adapters',
  'pnpm test:visual',
  // With no flag, Stryker fails in a clone that has no module to mutate.
  'pnpm test:mutation --allowEmpty',
]

const MS_PER_SECOND = 1_000

// The cause of a failed step, or undefined for a step that passed.
const failureOf = (step: string): string | undefined => {
  const [command, ...args] = step.split(' ')

  assert(command !== undefined)
  assert(args.length > 0)

  const { error, signal, status } = spawnSync(command, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
  })

  if (error !== undefined) {
    return `did not start: ${error.message}`
  }

  if (signal !== null) {
    return `ended by ${signal}`
  }

  return status === 0 ? undefined : `exited with ${status}`
}

const passes = (step: string): boolean => {
  console.log(`\nstart ${step}`)

  const startMs = performance.now()
  const failure = failureOf(step)
  const seconds = (performance.now() - startMs) / MS_PER_SECOND

  assert(seconds >= 0)

  const line =
    failure === undefined ? `go    ${step}` : `no-go ${step} ${failure}`

  console.log(`${line} (${seconds.toFixed(1)} s)`)

  return failure === undefined
}

// A push sends commits only, so a smaller limit with no commit is still a red push.
const changedPolicies = (): string[] =>
  Object.values(POLICY_PATHS).filter((path) => {
    const { output, status } = execute('git', [
      'status',
      '--porcelain',
      '--',
      path,
    ])

    assert(status === 0, `git status failed: ${output}`)

    return output.trim().length > 0
  })

assert(process.argv.length === 2, 'usage: pnpm prepr')

const passed = STEPS.every(passes)
const changed = changedPolicies().join(', ')

console.log(
  changed.length > 0
    ? `${changed} changed. Do: Commit ${changed}.`
    : 'no policy file changed',
)

process.exitCode = passed && changed.length === 0 ? 0 : 1
