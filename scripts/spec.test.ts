import { exists, readText } from './io.ts'
import { specProblems } from './spec.ts'
import { describe, expect, it } from 'vitest'

describe('specProblems', () => {
  const skeleton = [
    '# Spec',
    '',
    '## Purpose',
    '',
    '<!-- budget: 3 words -->',
    '',
    '## Flow N: <name>',
    '',
    '<!-- budget: 2 words -->',
    '',
    '## Data',
    '',
    '<!-- budget: 3 words -->',
    '',
  ].join('\n')

  it('passes a spec with each heading in order and each section in budget', () => {
    const spec = [
      '# Shop',
      '## Purpose',
      'Sell three hats.',
      '## Flow 1: Buy',
      'Pick, pay.',
      '## Flow 2: Return',
      'Send back.',
      '## Data',
      '<!-- budget: 3 words -->',
      'One hat table.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([])
  })

  it('names a missing heading', () => {
    const spec = ['## Purpose', 'Sell hats.', '## Flow 1: Buy', 'Pay.'].join(
      '\n',
    )

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The spec has no heading "## Data". Copy it from the skeleton.',
    ])
  })

  it('names a missing flow with the shape of its heading', () => {
    const spec = ['## Purpose', 'Sell hats.', '## Data', 'Hats.'].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The spec has no heading "## Flow 1: <name>". Copy it from the skeleton.',
    ])
  })

  it('names a section one word above its budget', () => {
    const spec = [
      '## Purpose',
      'Sell four red hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The section "## Purpose" has 4 words, and its budget is 3.',
    ])
  })

  it('counts the words of each repeated flow against the flow budget', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pick, pay.',
      '## Flow 2: Return',
      'Pack, ship, wait.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The section "## Flow 2: Return" has 3 words, and its budget is 2.',
    ])
  })

  it('names a heading out of the order of the skeleton', () => {
    const spec = [
      '## Data',
      'Hats.',
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pay.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Data" comes before "## Purpose". Put the headings in the order of the skeleton.',
    ])
  })

  it('names a heading that the skeleton does not hold', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
      '## Prices',
      'Ten.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Prices" is not in the skeleton.',
    ])
  })

  it('names a flow number that skips a number', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Flow 3: Return',
      'Send.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Flow 3: Return" has the number 3, and the number after 1 is 2.',
    ])
  })

  it('counts no word of a comment and no word of a subheading', () => {
    const spec = [
      '## Purpose',
      '<!-- budget: 3 words, the shape of the skeleton -->',
      '### Why',
      'Sell three hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([])
  })

  it('names a section with no words', () => {
    const spec = [
      '## Purpose',
      '',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The section "## Purpose" has no words. Write the section.',
    ])
  })

  it('names a flow heading that still holds the shape of the skeleton', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Flow N: <name>',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Flow N: <name>" has no number and no name. Write "## Flow 1: <the name of the flow>".',
    ])
  })

  it('names a heading that the spec holds two times', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Purpose',
      'Sell caps.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Purpose" is in the spec 2 times. Keep one.',
    ])
  })

  it('names a flow after the section that comes after the flows', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
      '## Flow 2: Return',
      'Send.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The heading "## Flow 2: Return" is out of the order of the skeleton.',
    ])
  })

  it('reads no heading in a code block and no heading in a comment', () => {
    const spec = [
      '## Purpose',
      'Sell hats.',
      '<!--',
      '## Old',
      '-->',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      '```',
      '## Hat table',
      '```',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([])
  })

  it('names text above the first section', () => {
    const spec = [
      '# Shop',
      'A shop.',
      '## Purpose',
      'Sell hats.',
      '## Flow 1: Buy',
      'Pay.',
      '## Data',
      'Hats.',
    ].join('\n')

    expect(specProblems(skeleton, spec)).toStrictEqual([
      'The spec has 2 words above "## Purpose". Move them into a section.',
    ])
  })

  it('passes a spec built from the headings of docs/spec-skeleton.md', () => {
    const real = readText('docs/spec-skeleton.md')
    const headings = real
      .split('\n')
      .filter((line) => line.startsWith('## '))
      .map((line) => line.replace('Flow N: <name>', 'Flow 1: Start'))

    expect(headings).toHaveLength(11)
    expect(
      specProblems(real, headings.map((one) => `${one}\nWords.`).join('\n')),
    ).toStrictEqual([])
  })

  it.runIf(exists('docs/spec.md'))(
    'finds the shape of docs/spec-skeleton.md in docs/spec.md',
    () => {
      expect(
        specProblems(
          readText('docs/spec-skeleton.md'),
          readText('docs/spec.md'),
        ),
      ).toStrictEqual([])
    },
  )
})
