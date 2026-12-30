import { readText } from '../io.ts'
import { titleProblems } from './treeChecks.ts'
import { describe, expect, it } from 'vitest'

describe('titleProblems', () => {
  it.each([
    ['one route', { '/': 'Shop' }],
    [
      'two routes that name the route and the product',
      { '/': 'Shop', '/cart': 'Cart - Shop' },
    ],
  ])('gives no problem for %s', (_case, titles) => {
    expect(titleProblems(titles)).toStrictEqual([])
  })

  it.each([
    ['an empty title', ''],
    ['a title of spaces', '  '],
  ])('refuses %s', (_case, title) => {
    expect(titleProblems({ '/': title })).toStrictEqual([
      'the route / has no title. Rule NAME-07.',
    ])
  })

  it('refuses two routes with one title', () => {
    expect(titleProblems({ '/': 'Shop', '/cart': 'Shop' })).toStrictEqual([
      'the routes / and /cart have the same title "Shop", so the title does not name the route. Rule NAME-07.',
    ])
  })

  it('refuses titles that share no product name', () => {
    expect(titleProblems({ '/': 'Home', '/cart': 'Cart' })).toStrictEqual([
      'the titles of the routes share no word, so no title names the product. Rule NAME-07.',
    ])
  })
})

// The user reads the list in the diff when a proven rule starts to name the gate.
describe('the proven rules that name pnpm a11y:tree', () => {
  it('are the rules that the gate tests', () => {
    const named = readText('docs/agents/accessibility.md')
      .split('\n')
      .filter((line) =>
        /^- \*\*[A-Z]+-\d{2} \([AMR], proven.*Test:.*`pnpm a11y:tree`/u.test(
          line,
        ),
      )
      .map((line) => line.split(' ')[1]?.replace('**', ''))

    expect(named).toStrictEqual([
      'UI-07',
      'NAME-04',
      'NAME-07',
      'FOC-01',
      'FOC-02',
      'FOC-03',
      'CON-03',
      'SIZE-01',
      'SIZE-02',
      'SIZE-03',
      'SIZE-04',
      'SIZE-05',
      'SIZE-08',
      'MOT-02',
      'MOT-03',
      'NAV-03',
      'NAV-07',
      'FORM-10',
      'EV-07',
    ])
  })
})
