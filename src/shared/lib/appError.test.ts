import { appError, messageOf } from './appError.ts'
import { describe, expect, it } from 'vitest'

describe('appError', () => {
  it('holds the code, the context, and the detail', () => {
    expect(appError('server', 'load rates', '503')).toStrictEqual({
      code: 'server',
      context: 'load rates',
      detail: '503',
    })
  })

  it('refuses an error with no context', () => {
    expect(() => appError('server', '', '503')).toThrow(
      'assertion failed: an error names its context',
    )
  })
})

describe('messageOf', () => {
  it.each([
    [
      'malformed',
      'The server sent data that the app cannot read. Reload the page.',
    ],
    [
      'network',
      'The app cannot reach the server. Test the connection, then retry.',
    ],
    ['server', 'The server had an error. Retry in one minute.'],
    ['shed', 'The app is busy. Retry in one minute.'],
    ['timeout', 'The server did not answer in time. Retry.'],
    ['unexpected', 'The app hit a bug. Reload the page.'],
  ] as const)('gives the text of the code %s', (code, message) => {
    expect(messageOf(code)).toBe(message)
  })
})
