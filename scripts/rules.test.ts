import { readText } from './io.ts'
import { POLICY_PATHS } from './policies.ts'
import {
  citationProblems,
  collisionProblems,
  identifiersOf,
  isIdentifier,
  parseRules,
  ruleLinesOf,
  uncausedNumberProblems,
  unparsedProblems,
} from './rules.ts'
import { describe, expect, it } from 'vitest'

const SOURCES = [
  {
    file: 'docs/agents/accessibility.md',
    text: [
      '- **SOT-01 (M, proven, project).** The accessibility rule.',
      '- **DEV-01 (M, proven, project).** The accessibility deviation rule.',
      '',
    ].join('\n'),
  },
  {
    file: 'docs/agents/security.md',
    text: [
      '- **SOT-01 (M).** The security rule.',
      '- **DEP-01 (M).** The dependency rule.',
      '',
    ].join('\n'),
  },
]

describe('collisionProblems', () => {
  it('refuses an identifier that two rule files hold', () => {
    expect(collisionProblems(SOURCES, 'DOC-03')).toStrictEqual([
      'SOT-01 is a rule of docs/agents/accessibility.md and docs/agents/security.md. Give the subsequent file its own prefix. Rule DOC-03.',
    ])
  })

  it('passes identifiers that one rule file holds each', () => {
    expect(collisionProblems(SOURCES.slice(1, 2), 'DOC-03')).toStrictEqual([])
  })
})

describe('isIdentifier', () => {
  it.each([
    ['DEP-01', true],
    ['COLOR-07', true],
    ['dep-01', false],
    ['DEP-1', false],
    ['DEP-100', false],
    ['DEP', false],
    ['', false],
  ])('reads %s as %s', (value, wanted) => {
    expect(isIdentifier(value)).toBe(wanted)
  })
})

describe('ruleLinesOf', () => {
  it('gives one line for an identifier of one file', () => {
    expect(ruleLinesOf(SOURCES, 'DEP-01')).toStrictEqual([
      {
        file: 'docs/agents/security.md',
        line: '- **DEP-01 (M).** The dependency rule.',
      },
    ])
  })

  it('gives two lines for an identifier that the two files hold', () => {
    expect(
      ruleLinesOf(SOURCES, 'SOT-01').map((found) => found.file),
    ).toStrictEqual(['docs/agents/accessibility.md', 'docs/agents/security.md'])
  })

  it('gives no line for an identifier that no file holds', () => {
    expect(ruleLinesOf(SOURCES, 'NOPE-99')).toStrictEqual([])
  })
})

describe('identifiersOf', () => {
  it('gives each identifier of the two files one time', () => {
    expect([...identifiersOf(SOURCES)].toSorted()).toStrictEqual([
      'DEP-01',
      'DEV-01',
      'SOT-01',
    ])
  })
})

describe('citationProblems', () => {
  const known = new Set(['DEP-01', 'DEV-01', 'SOT-01'])

  it('gives no problem for a citation that names a rule', () => {
    const citing = [
      { file: 'scripts/deps.ts', text: 'the line. Rule DEP-01.\n' },
    ]

    expect(citationProblems(citing, known, 'DOC-02')).toStrictEqual([])
  })

  it('names the file and the line of a citation that no rule holds', () => {
    const citing = [
      { file: 'scripts/deps.ts', text: 'first\nthe line. Rule DEP-99.\n' },
    ]

    expect(citationProblems(citing, known, 'DOC-02')).toStrictEqual([
      'scripts/deps.ts line 2 names DEP-99, and no rule file holds it. Rule DOC-02.',
    ])
  })

  it('gives one problem for each stale citation on one line', () => {
    const citing = [
      { file: 'docs/note.md', text: 'Rule DEP-99 and Rule KEY-98.\n' },
    ]

    expect(citationProblems(citing, known, 'DOC-02')).toHaveLength(2)
  })
})

describe('parseRules', () => {
  const rulesText = [
    '- **SOT-01 (M, proven).** The security shape, with two fields.',
    '- **REPO-05 (A, proven, public only).** The security shape, with a qualifier.',
    '- **COLOR-02 (M, attested, WCAG 1.4.3 + 1.4.6).** The accessibility shape.',
    '- **DEV-01 (R, impossible, project).** The accessibility shape of the project.',
    '',
  ].join('\n')

  it('reads the two-field shape of the security file', () => {
    expect(parseRules(rulesText)[0]).toStrictEqual({
      category: 'M',
      criteria: [],
      id: 'SOT-01',
      layer: 'proven',
    })
  })

  it('gives no criterion for a third field that names no criterion', () => {
    expect(parseRules(rulesText)[1]?.criteria).toStrictEqual([])
  })

  it('gives each criterion of the third field', () => {
    expect(parseRules(rulesText)[2]?.criteria).toStrictEqual(['1.4.3', '1.4.6'])
  })

  it('gives the category and the layer of each rule', () => {
    const shapes = parseRules(rulesText).map(
      (rule) => `${rule.category} ${rule.layer}`,
    )

    expect(shapes).toStrictEqual([
      'M proven',
      'A proven',
      'M attested',
      'R impossible',
    ])
  })
})

describe('unparsedProblems', () => {
  it('gives no problem when each rule bullet parses', () => {
    const rulesText = '- **SOT-01 (M, proven).** The rule.\n'

    expect(
      unparsedProblems(rulesText, parseRules(rulesText), 'DOC-01'),
    ).toStrictEqual([])
  })

  it('counts a rule bullet that names no layer', () => {
    const rulesText = [
      '- **SOT-01 (M, proven).** The rule.',
      '- **SOT-02 (M).** The rule with no layer.',
      '',
    ].join('\n')

    expect(
      unparsedProblems(rulesText, parseRules(rulesText), 'DOC-01'),
    ).toHaveLength(1)
  })

  it.each(['pendin', 'xpending', 'pendingx'])(
    'counts a rule bullet with the misspelled layer %s',
    (layer) => {
      const rulesText = [
        '- **SOT-01 (M, proven).** The rule.',
        `- **SOT-02 (M, ${layer}).** The rule with a misspelled layer.`,
        '',
      ].join('\n')

      expect(
        unparsedProblems(rulesText, parseRules(rulesText), 'DOC-01'),
      ).toStrictEqual([
        '1 bullet lines do not parse as a rule line. Read the shape in the section "How to read a rule". Rule DOC-01.',
      ])
    },
  )

  it.each(['impossible', 'proven', 'attested', 'pending', 'retired'])(
    'gives no problem for the layer %s',
    (layer) => {
      const rulesText = `- **SOT-01 (M, ${layer}).** The rule.\n`

      expect(
        unparsedProblems(rulesText, parseRules(rulesText), 'DOC-01'),
      ).toStrictEqual([])
    },
  )
})

describe('uncausedNumberProblems', () => {
  const policyOf = (...lines: string[]) => ({
    file: 'x/policy.yaml',
    text: [...lines, ''].join('\n'),
  })

  it('names a numeric key with no comment line above it', () => {
    const policy = policyOf('network:', '  timeout_ms: 5000')

    expect(uncausedNumberProblems(policy)).toStrictEqual([
      'x/policy.yaml line 2: timeout_ms has no comment line of 5 words or more directly above it.',
    ])
  })

  it('passes a numeric key under a comment of five words', () => {
    const policy = policyOf('  # A call ends after five seconds.', '  a: 5')

    expect(uncausedNumberProblems(policy)).toStrictEqual([])
  })

  it('refuses a comment of four words', () => {
    const policy = policyOf('  # A call ends there.', '  a: 5')

    expect(uncausedNumberProblems(policy)).toHaveLength(1)
  })

  it('refuses a comment with a blank line between it and the key', () => {
    const policy = policyOf('# A call ends after five seconds.', '', 'a: 5')

    expect(uncausedNumberProblems(policy)).toHaveLength(1)
  })

  it.each([
    ['a decimal', 'large_text_min: 4.5'],
    ['an exponent', 'bytes_max: 1e3'],
    ['an uppercase key', '  S1: 1'],
    ['a key in a list item', '  - margin: 5'],
    ['a key with a comment on its own line', '  a: 5 # the cause'],
  ])('names %s', (_, line) => {
    expect(uncausedNumberProblems(policyOf('top:', line))).toHaveLength(1)
  })

  it.each([
    ['a quoted number', "weekly_time_utc: '06:00'"],
    ['a word', 'pin: sha'],
    ['a boolean', 'pin_exact: true'],
    ['a parent key', 'deadline_days:'],
    ['a version string', 'tool: 1.2.3'],
  ])('passes %s', (_, line) => {
    expect(uncausedNumberProblems(policyOf('top:', line))).toStrictEqual([])
  })

  it.each([
    POLICY_PATHS.a11y,
    POLICY_PATHS.bundle,
    POLICY_PATHS.exposure,
    POLICY_PATHS.resilience,
    POLICY_PATHS.security,
    POLICY_PATHS.timing,
  ])('finds a cause above each number of %s', (file) => {
    expect(
      uncausedNumberProblems({ file, text: readText(file) }),
    ).toStrictEqual([])
  })
})
