import { markupProblems } from './markupChecks.ts'
import { describe, expect, it } from 'vitest'

const pageWith = (body: string): string =>
  `<!doctype html>\n<html lang="en"><head><title>Shop</title></head><body>${body}</body></html>`

describe('markupProblems', () => {
  it('gives no problem for a page that obeys each rule', async () => {
    expect(
      await markupProblems('dist/index.html', pageWith('<main></main>'), [
        'wcag/h37',
        'duplicate-id',
      ]),
    ).toStrictEqual([])
  })

  it('names the file, the line, and the rule of an image with no text', async () => {
    expect(
      await markupProblems('dist/index.html', pageWith('<img src="a.png">'), [
        'wcag/h37',
      ]),
    ).toStrictEqual([
      'dist/index.html:2 breaks the html-validate rule wcag/h37: <img> is missing required "alt" attribute. Rule UI-07.',
    ])
  })

  it('names the route of the markup that a browser rendered', async () => {
    expect(
      await markupProblems('the route /shop', pageWith('<img src="a.png">'), [
        'wcag/h37',
      ]),
    ).toStrictEqual([
      'the route /shop:2 breaks the html-validate rule wcag/h37: <img> is missing required "alt" attribute. Rule UI-07.',
    ])
  })

  it('refuses two elements with one identifier for the policy name duplicate-id', async () => {
    expect(
      await markupProblems(
        'dist/index.html',
        pageWith('<p id="a"></p><p id="a"></p>'),
        ['duplicate-id'],
      ),
    ).toStrictEqual([
      'dist/index.html:2 breaks the html-validate rule no-dup-id: Duplicate ID "a". Rule UI-07.',
    ])
  })

  it('refuses a rule name that html-validate does not have', async () => {
    expect(
      await markupProblems('dist/index.html', pageWith(''), ['no-such-rule']),
    ).toStrictEqual([
      "dist/index.html:1 breaks the html-validate rule no-such-rule: Definition for rule 'no-such-rule' was not found. Rule UI-07.",
    ])
  })
})
