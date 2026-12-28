import { goldenDifference, goldenFileOf } from './goldenChecks.ts'
import { describe, expect, it } from 'vitest'

const GOLDEN = [
  '- main:',
  '  - heading "Shop" [level=1]',
  '  - link "Cart":',
  '    - /url: /cart',
].join('\n')

describe('goldenFileOf', () => {
  it.each([
    ['/', 'a11y/aria/_.yaml'],
    ['/checkout/payment', 'a11y/aria/_checkout_payment.yaml'],
  ])('gives the route %s the file %s', (route, file) => {
    expect(goldenFileOf('a11y/aria', route)).toBe(file)
  })
})

describe('goldenDifference', () => {
  it('gives no difference for the same content', () => {
    expect(goldenDifference(GOLDEN, GOLDEN)).toBeUndefined()
  })

  it('reads the content and not the comments, the indents, or the quote marks', () => {
    const written = [
      '# The first screen.',
      '- "main":',
      '    - heading "Shop" [level=1]',
      '    - \'link "Cart"\':',
      '        - /url: "/cart"',
      '',
    ].join('\n')

    expect(goldenDifference(written, GOLDEN)).toBeUndefined()
  })

  it('names the first line that differs', () => {
    expect(
      goldenDifference(GOLDEN, GOLDEN.replace('[level=1]', '[level=2]')),
    ).toBe(
      'line 2 of the golden file is "  - heading "Shop" [level=1]", and the page gives "  - heading "Shop" [level=2]"',
    )
  })

  it.each([
    [
      'the page has one more line',
      '- main',
      '- main\n- contentinfo',
      'line 2 of the golden file is absent, and the page gives "- contentinfo"',
    ],
    [
      'the page has one line less',
      '- main\n- contentinfo',
      '- main',
      'line 2 of the golden file is "- contentinfo", and the page gives no line',
    ],
    [
      'the golden file is empty',
      '# nothing\n',
      '- main',
      'line 1 of the golden file is absent, and the page gives "- main"',
    ],
  ])('names the line when %s', (_case, golden, observed, difference) => {
    expect(goldenDifference(golden, observed)).toBe(difference)
  })

  it('names a line that moved to a different parent', () => {
    expect(
      goldenDifference(
        '- navigation:\n  - link "Cart"\n- main',
        '- navigation:\n  - link "Cart"\n  - main',
      ),
    ).toBe(
      'line 3 of the golden file is "- main", and the page gives "  - main"',
    )
  })

  it('reads a text that looks as a number as text', () => {
    expect(goldenDifference('- text: 2026', '- text: "2026"')).toBeUndefined()
  })

  it('gives no difference for two empty lists', () => {
    expect(goldenDifference('[]', '')).toBeUndefined()
  })

  it('names the line of a long name and does not divide it', () => {
    const name = 'word '.repeat(40).trim()

    expect(goldenDifference('- main', `- link "${name}"`)).toBe(
      `line 1 of the golden file is "- main", and the page gives "- link "${name}""`,
    )
  })
})
