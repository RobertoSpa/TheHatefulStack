import { readYaml } from './io.ts'
import assert from 'node:assert'

export const POLICY_PATHS = {
  a11y: 'a11y/policy.yaml',
  bundle: 'bundle/policy.yaml',
  exposure: 'exposure/policy.yaml',
  resilience: 'resilience/policy.yaml',
  security: 'security/policy.yaml',
  timing: 'timing/policy.yaml',
} as const

const FILES_MAX = 100_000

// A policy file that permits some changes next to it is not here. Its own pipeline tests it.
const POLICY_ONLY_RULES: Record<string, string> = {
  'a11y/policy.yaml': 'ASOT-04',
  'exposure/policy.yaml': 'ESOT-04',
  'resilience/policy.yaml': 'RSOT-03',
  'security/policy.yaml': 'SOT-04',
  'timing/policy.yaml': 'TSOT-04',
}

export const readPolicy = <P extends { gates: string[] }>(path: string): P => {
  assert(path.endsWith('policy.yaml'))

  const policy = readYaml<null | P>(path)

  assert(policy !== null, `${path} holds no policy`)
  assert(Array.isArray(policy.gates))
  assert(policy.gates.length > 0)

  return policy
}

// A new policy file is not a change of a limit, so only a file that is on the base counts.
export const policyIsolationProblems = (
  existing: string[],
  changed: string[],
): string[] => {
  assert(changed.length <= FILES_MAX)
  assert(existing.every((path) => changed.includes(path)))

  const others = changed.length - 1
  const problems = Object.entries(POLICY_ONLY_RULES)
    .filter(([path]) => existing.includes(path) && others > 0)
    .map(
      ([path, rule]) =>
        `${path} changes with ${others} other file${others === 1 ? '' : 's'}. It is its own pull request. Rule ${rule}.`,
    )
    .toSorted()

  assert(problems.length <= Object.keys(POLICY_ONLY_RULES).length)

  return problems
}
