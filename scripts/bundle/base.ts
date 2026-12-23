import { execute } from '../io.ts'
import { problem } from './shared.ts'
import assert from 'node:assert'
import { join } from 'node:path'

// Puts the files of a commit and their packages in folder. No install script runs.
export const checkoutProblems = (commit: string, folder: string): string[] => {
  assert(commit.length > 0)
  assert(folder.length > 0)

  const archive = join(folder, 'base.tar')
  const steps: Array<[string, string[]]> = [
    ['git', ['archive', '--format=tar', '-o', archive, commit]],
    ['tar', ['-xf', archive, '-C', folder]],
    [
      'pnpm',
      ['--dir', folder, 'install', '--frozen-lockfile', '--ignore-scripts'],
    ],
  ]

  for (const [command, args] of steps) {
    const run = execute(command, args)

    if (run.status !== 0) {
      const line = problem(
        `${command} failed for the base commit ${commit}`,
        'Correct the cause that the lines below give',
        'FAIL-01',
      )

      return [`${line}\n${run.output}`]
    }
  }

  return []
}
