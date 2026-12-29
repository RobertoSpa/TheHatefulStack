import { routeStatesOf, type StatesRecord } from './states.ts'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const OPEN = { clicks: ['Edit'], name: 'open' }

describe('routeStatesOf', () => {
  it('gives each state with the path of its route', () => {
    const saved = { name: 'signed-in', storage: { token: 'fake' } }

    expect(
      routeStatesOf(
        [
          { path: '/', states: [OPEN, saved] },
          { path: '/about', states: [OPEN] },
        ],
        ['/', '/about'],
      ),
    ).toStrictEqual([
      { path: '/', state: OPEN },
      { path: '/', state: saved },
      { path: '/about', state: OPEN },
    ])
  })

  it('gives no state for a file with no record', () => {
    expect(routeStatesOf([], ['/'])).toStrictEqual([])
  })

  it.each([
    [
      'a path that is not a route',
      [{ path: '/gone', states: [OPEN] }],
      '/gone of e2e/states.yaml is not a route of bundle/policy.yaml',
    ],
    [
      'a second state with the same name',
      [{ path: '/', states: [OPEN, OPEN] }],
      'the route / has two states with the name open',
    ],
    [
      'a second record that repeats a state of the first one',
      [
        { path: '/', states: [OPEN] },
        { path: '/', states: [OPEN] },
      ],
      'the route / has two states with the name open',
    ],
    [
      'a record with no state',
      [{ path: '/', states: [] }],
      'the record of / has no state',
    ],
    [
      'a state that changes nothing',
      [{ path: '/', states: [{ clicks: [], name: 'same' }] }],
      'the state same of / has no click, no storage, and no answer',
    ],
    [
      'a key that is not a part of a state',
      [{ path: '/', states: [{ click: ['Edit'], name: 'open' }] }],
      'the state open of / has the unknown key click',
    ],
  ])('refuses %s', (_, records, message) => {
    expect(() => routeStatesOf(records, ['/'])).toThrow(message)
  })

  it('refuses clicks that are one text and not a list', () => {
    const records = parse(
      '- { path: /, states: [{ name: open, clicks: Edit }] }',
    ) as StatesRecord[]

    expect(() => routeStatesOf(records, ['/'])).toThrow(
      'the clicks of the state open of / are not a list',
    )
  })
})
