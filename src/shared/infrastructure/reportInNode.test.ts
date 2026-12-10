import { createNull } from './report.ts'
import { describe, expect, it } from 'vitest'

describe('report in Node', () => {
  it('records a report with the five fields', () => {
    const reporter = createNull('r1')

    reporter.report({ code: 'timeout', context: 'load', detail: 'x' }, '/home')

    expect(reporter.reports).toStrictEqual([
      {
        code: 'timeout',
        context: 'load',
        detail: 'x',
        release: 'r1',
        route: '/home',
      },
    ])
  })

  it('refuses a report with no route', () => {
    const reporter = createNull('r1')

    expect(() => {
      reporter.report({ code: 'timeout', context: 'load', detail: 'x' }, '')
    }).toThrow('assertion failed: a report names its route')
    expect(reporter.reports).toStrictEqual([])
  })

  it('refuses a report with no context', () => {
    const reporter = createNull('r1')

    expect(() => {
      reporter.report({ code: 'timeout', context: '', detail: 'x' }, '/home')
    }).toThrow('assertion failed: a report names its context')
    expect(reporter.reports).toStrictEqual([])
  })

  it('refuses a reporter with no release', () => {
    expect(() => createNull('')).toThrow(
      'assertion failed: a reporter names its release',
    )
  })
})
