import { ancestorsOf } from './git.ts'
import { stackParent } from './stackChecks.ts'
import assert from 'node:assert'

const USAGE =
  'usage: stackParent.ts <remote ref> <head sha> [<sha of each other pushed branch>]'

const main = (argv: string[]): number => {
  const [remoteRef, head, ...pushed] = argv

  assert(remoteRef !== undefined, USAGE)
  assert(remoteRef.startsWith('refs/heads/'), USAGE)
  assert(head !== undefined, USAGE)
  assert(/^[0-9a-f]{40}$/u.test(head), USAGE)

  const own = remoteRef.replace(/^refs\/heads\//u, 'refs/remotes/origin/')

  console.log(stackParent(own, ancestorsOf(head, pushed)))

  return 0
}

process.exitCode = main(process.argv.slice(2))
