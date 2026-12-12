import { checkAdapters, writeAdapters } from './exposure/adaptersGate.ts'
import { checkData } from './exposure/data.ts'
import { checkOutput } from './exposure/output.ts'
import { checkPolicy } from './exposure/policy.ts'
import { checkLive, checkProbe } from './exposure/probe.ts'
import { type Policy } from './exposure/shared.ts'
import { type Gate, report, runGates } from './gates.ts'
import { POLICY_PATHS, readPolicy } from './policies.ts'

const GATES: Record<string, Gate<Policy>> = {
  adapters: checkAdapters,
  data: checkData,
  live: checkLive,
  output: checkOutput,
  policy: (loaded) => checkPolicy(loaded, Object.keys(GATES)),
  probe: checkProbe,
}
// write is a command and not a gate, the one writer of the adapters.
const WRITE = 'write'

const argv = process.argv.slice(2)
const policy = readPolicy<Policy>(POLICY_PATHS.exposure)

process.exitCode =
  argv[0] === WRITE
    ? Number(!report(WRITE, await writeAdapters(policy)))
    : await runGates(GATES, policy, argv)
