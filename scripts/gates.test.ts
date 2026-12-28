import { runGates } from './gates.ts'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const GATES = {
  broken: () => ({ notes: [], problems: ['the check failed. Rule DEV-01.'] }),
  clean: () => ({ notes: ['1 file read'], problems: [] }),
  later: async () => ({ notes: [], problems: [] }),
}

// A process of its own, so the test reads the real output of the runner.
const outputOf = (names: string[]): string => {
  const call = `import { runGates } from '${join(import.meta.dirname, 'gates.ts')}'
const gates = {
  clean: () => ({ notes: ['1 file read'], problems: [] }),
  crash: () => { throw new Error('no manifest') },
  deps: () => ({ notes: [], problems: ['1 old package. Do: Update it.'] }),
  policy: () => ({ notes: ['2 keys read'], problems: ['no key. Do: Add it.', 'no date. Do: Add it.'] }),
}
process.exitCode = await runGates(gates, { gates: ${JSON.stringify(names)} }, [])`

  return spawnSync(process.execPath, ['--input-type=module', '--eval', call], {
    encoding: 'utf8',
  }).stdout
}

describe('runGates', () => {
  it('runs the gates of the policy when no gate is named, and gives 0 when each is go', async () => {
    expect(await runGates(GATES, { gates: ['clean', 'later'] }, [])).toBe(0)
  })

  it('gives 1 when one named gate is no-go', async () => {
    expect(
      await runGates(GATES, { gates: ['clean'] }, ['clean', 'broken']),
    ).toBe(1)
  })

  it('runs each gate after a no-go', async () => {
    const ran: string[] = []
    const gates = {
      broken: () => {
        ran.push('broken')

        return { notes: [], problems: ['the check failed. Rule DEV-01.'] }
      },
      clean: () => {
        ran.push('clean')

        return { notes: [], problems: [] }
      },
    }

    expect(await runGates(gates, { gates: ['broken', 'clean'] }, [])).toBe(1)
    expect(ran).toStrictEqual(['broken', 'clean'])
  })

  it('refuses a name that is not a gate, also a name that every object has', async () => {
    await expect(
      runGates(GATES, { gates: ['clean'] }, ['constructor']),
    ).rejects.toThrow('constructor is not a gate')
  })

  it('runs no gate when one name is not a gate, so the log hides no failed gate', () => {
    expect(outputOf(['deps', 'typo'])).toBe('')
  })
  it('prints each failed gate one time, at the end, before one line that names them all', () => {
    expect(outputOf(['policy', 'deps', 'clean']))
      .toBe(`failed policy, reasons at the end
failed deps, reasons at the end
go    clean
       note: 1 file read
no-go policy
       note: 2 keys read
       no key. Do: Add it.
       no date. Do: Add it.
no-go deps
       1 old package. Do: Update it.
no-go 2 of 3 gates: policy, deps
`)
  })

  it('names the one failed gate in the last line when a later gate is go', () => {
    expect(outputOf(['deps', 'clean']).trimEnd().split('\n').at(-1)).toBe(
      'no-go 1 of 2 gates: deps',
    )
  })

  it('prints no line for a failed gate when each gate is go', () => {
    expect(outputOf(['clean'])).toBe('go    clean\n       note: 1 file read\n')
  })

  it('names a gate that crashes, and the failed gate before it, in the last line', () => {
    const output = outputOf(['deps', 'crash', 'clean'])

    expect(output).toContain('no-go crash\n       Error: no manifest\n')
    expect(output).toContain('go    clean\n')
    expect(output.trimEnd().split('\n').at(-1)).toBe(
      'no-go 2 of 3 gates: deps, crash',
    )
  })
})
