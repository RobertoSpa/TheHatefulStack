import { checkTimeouts } from './timeouts.ts'
import { describe, expect, it } from 'vitest'

const reportOf = (statuses: string[]) => ({
  files: {
    'src/form.ts': {
      mutants: statuses.map((status, index) => ({
        location: { start: { column: 1, line: index + 1 } },
        mutatorName: 'StringLiteral',
        status,
      })),
    },
  },
})

describe('checkTimeouts', () => {
  it('passes 2 timeouts in 100 tested mutants, and names the two', () => {
    const statuses = [
      ...Array.from({ length: 98 }, () => 'Killed'),
      'Timeout',
      'Timeout',
    ]

    expect(checkTimeouts(reportOf(statuses))).toStrictEqual({
      lines: [
        '2 of 100 tested mutants timed out, the limit is 2%',
        'src/form.ts:99 StringLiteral',
        'src/form.ts:100 StringLiteral',
      ],
      ok: true,
    })
  })

  it('refuses 3 timeouts in 100 tested mutants, one past the limit', () => {
    const statuses = [
      ...Array.from({ length: 97 }, () => 'Survived'),
      'Timeout',
      'Timeout',
      'Timeout',
    ]

    expect(checkTimeouts(reportOf(statuses))).toStrictEqual({
      lines: [
        '3 of 100 tested mutants timed out, the limit is 2%',
        'src/form.ts:98 StringLiteral',
        'src/form.ts:99 StringLiteral',
        'src/form.ts:100 StringLiteral',
      ],
      ok: false,
    })
  })

  it('counts only the mutants that ran', () => {
    const statuses = ['Timeout', 'Ignored', 'NoCoverage', 'CompileError']

    expect(checkTimeouts(reportOf(statuses))).toStrictEqual({
      lines: [
        '1 of 1 tested mutants timed out, the limit is 2%',
        'src/form.ts:1 StringLiteral',
      ],
      ok: false,
    })
  })

  it('passes a report with no tested mutant', () => {
    expect(checkTimeouts(reportOf(['Ignored']))).toStrictEqual({
      lines: ['0 of 0 tested mutants timed out, the limit is 2%'],
      ok: true,
    })
  })
})
