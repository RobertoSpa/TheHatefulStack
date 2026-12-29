import { maintainedOutcome, sourceProjectsOf } from './maintainedChecks.ts'
import { describe, expect, it } from 'vitest'

const answer = (stdout: string) => ({ output: stdout, status: 0, stdout })
const notFound = { output: 'HTTP 404', status: 404, stdout: '' }
const unavailable = { output: 'HTTP 503', status: 503, stdout: '' }
const version = answer(
  JSON.stringify({
    relatedProjects: [
      {
        projectKey: { id: 'github.com/a/left-pad' },
        relationType: 'SOURCE_REPO',
      },
    ],
  }),
)
const scored = (score: number, overallScore = 5) =>
  answer(
    JSON.stringify({
      scorecard: {
        checks: [
          { name: 'Code-Review', score: 0 },
          { name: 'Maintained', score },
        ],
        overallScore,
      },
    }),
  )

describe('sourceProjectsOf', () => {
  it('gives each source repository one time and no issue tracker', () => {
    const stdout = JSON.stringify({
      relatedProjects: [
        {
          projectKey: { id: 'github.com/a/tracker' },
          relationType: 'ISSUE_TRACKER',
        },
        {
          projectKey: { id: 'github.com/a/left-pad' },
          relationType: 'SOURCE_REPO',
        },
        {
          projectKey: { id: 'github.com/a/left-pad' },
          relationType: 'SOURCE_REPO',
        },
      ],
    })

    expect(sourceProjectsOf(answer(stdout))).toStrictEqual([
      'github.com/a/left-pad',
    ])
  })

  it.each([
    ['an answer with no related project', answer('{}')],
    ['an answer that is not JSON', answer('<html>')],
    ['an HTTP error', unavailable],
  ])('gives no repository for %s', (_name, execution) => {
    expect(sourceProjectsOf(execution)).toStrictEqual([])
  })
})

describe('maintainedOutcome', () => {
  it('refuses a dependency whose source repository scores 0', () => {
    expect(
      maintainedOutcome(
        [{ name: 'left-pad', projects: [scored(0)], version }],
        [],
        [],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-12 deps.dev: left-pad has a source repository with the Maintained score 0',
      ],
    })
  })

  it('passes a dependency whose source repository scores 1', () => {
    expect(
      maintainedOutcome(
        [{ name: 'left-pad', projects: [scored(1)], version }],
        [],
        [],
        5,
      ),
    ).toStrictEqual({ notes: [], problems: [] })
  })

  it.each([
    ['no source repository', version, []],
    ['a version that deps.dev does not hold', notFound, []],
    ['a repository that deps.dev does not hold', version, [notFound]],
    ['a repository with no Scorecard data', version, [answer('{}')]],
    ['a score of -1, which is no result', version, [scored(-1, -1)]],
  ])('passes and names a dependency with %s', (_name, found, projects) => {
    expect(
      maintainedOutcome(
        [{ name: 'react', projects, version: found }],
        [],
        [],
        5,
      ),
    ).toStrictEqual({
      notes: [
        '1 of 1 dependencies have no Maintained score: react',
        '1 of 1 dependencies have no Scorecard score: react',
      ],
      problems: [],
    })
  })

  it.each([
    ['less than', 4.9],
    ['far less than', 0],
  ])(
    'refuses a dependency with a Scorecard score %s the limit',
    (_name, score) => {
      expect(
        maintainedOutcome(
          [{ name: 'left-pad', projects: [scored(10, score)], version }],
          [],
          [],
          5,
        ),
      ).toStrictEqual({
        notes: [],
        problems: [
          `DEP-13 deps.dev: left-pad has a source repository with the Scorecard score ${score}, policy wants 5 or more`,
        ],
      })
    },
  )

  it('refuses one time a dependency with one of two repositories below the limit', () => {
    expect(
      maintainedOutcome(
        [
          {
            name: 'left-pad',
            projects: [scored(10, 7), scored(10, 3.5)],
            version,
          },
        ],
        [],
        [],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-13 deps.dev: left-pad has a source repository with the Scorecard score 3.5, policy wants 5 or more',
      ],
    })
  })

  it('refuses under the two rules when the two scores are low and no field is in the record', () => {
    expect(
      maintainedOutcome(
        [{ name: 'left-pad', projects: [scored(0, 3.5)], version }],
        [{ name: 'left-pad' }],
        [],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-12 deps.dev: left-pad has a source repository with the Maintained score 0',
        'DEP-13 deps.dev: left-pad has a source repository with the Scorecard score 3.5, policy wants 5 or more',
      ],
    })
  })

  it.each([
    [{ name: 'left-pad', unmaintained: 'no other package pads' }, 'DEP-13'],
    [{ low_score: 'no other package pads', name: 'left-pad' }, 'DEP-12'],
    [{ low_score: '', name: 'left-pad' }, 'DEP-12,DEP-13'],
  ])(
    'keeps a dependency only for the score that its record explains: %o',
    (record, rules) => {
      const { problems } = maintainedOutcome(
        [{ name: 'left-pad', projects: [scored(0, 3.5)], version }],
        [record],
        [],
        5,
      )

      expect(problems.map((problem) => problem.split(' ')[0]).join(',')).toBe(
        rules,
      )
    },
  )

  it('passes a low Scorecard score only for the package that a deviation names', () => {
    expect(
      maintainedOutcome(
        [
          { name: 'left-pad', projects: [scored(10, 3.5)], version },
          { name: 'right-pad', projects: [scored(10, 3.5)], version },
        ],
        [{ name: 'left-pad' }, { name: 'right-pad' }],
        [{ place: 'left-pad', rule: 'DEP-13' }],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-13 deps.dev: right-pad has a source repository with the Scorecard score 3.5, policy wants 5 or more',
      ],
    })
  })

  it.each([
    ['the version', unavailable, [], 'HTTP 503'],
    ['the repository', version, [unavailable], 'HTTP 503'],
    ['a text', version, [answer('<html>')], 'the answer is not JSON'],
  ])(
    'refuses with the name and the error when the API fails for %s',
    (_name, found, projects, error) => {
      expect(
        maintainedOutcome(
          [{ name: 'react', projects, version: found }],
          [],
          [],
          5,
        ),
      ).toStrictEqual({
        notes: [],
        problems: [
          `DEP-12 DEP-13 deps.dev: the request for react failed: ${error}`,
        ],
      })
    },
  )

  it('passes a score of 0 only for the package that a deviation names', () => {
    const answers = [
      { name: 'left-pad', projects: [scored(0)], version },
      { name: 'right-pad', projects: [scored(0)], version },
    ]

    expect(
      maintainedOutcome(
        answers,
        [{ name: 'left-pad' }, { name: 'right-pad' }],
        [{ place: 'left-pad', rule: 'DEP-12' }],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-12 deps.dev: right-pad has a source repository with the Maintained score 0',
      ],
    })
  })

  it('passes a score of 0 only for the package whose record says why it stays', () => {
    const answers = [
      { name: 'left-pad', projects: [scored(0)], version },
      { name: 'right-pad', projects: [scored(0)], version },
    ]
    const records = [
      { name: 'left-pad', unmaintained: 'no other package pads' },
      { cause: 'pads the other side', name: 'right-pad' },
    ]

    expect(maintainedOutcome(answers, records, [], 5)).toStrictEqual({
      notes: [],
      problems: [
        'DEP-12 deps.dev: right-pad has a source repository with the Maintained score 0',
      ],
    })
  })

  it('refuses a failed request for a package whose record says why it stays', () => {
    expect(
      maintainedOutcome(
        [{ name: 'left-pad', projects: [], version: unavailable }],
        [
          {
            low_score: 'no other package pads',
            name: 'left-pad',
            unmaintained: 'no other package pads',
          },
        ],
        [],
        5,
      ),
    ).toStrictEqual({
      notes: [],
      problems: [
        'DEP-12 DEP-13 deps.dev: the request for left-pad failed: HTTP 503',
      ],
    })
  })
})
