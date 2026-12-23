import assert from 'node:assert'

type Budget = { heading: string; wordsMax: number }
type Outline = { preamble: string[]; sections: SpecSection[] }
type Placed = { heading: string; shape: string }
type SpecSection = { body: string[]; heading: string }

const SECTION_HEADING = '## '
const TITLE = '# '
const FENCE = '```'
const FLOW_SKELETON = '## Flow N: <name>'
const FLOW_FIRST = '## Flow 1: <name>'
const FLOW_SPEC = /^## Flow (\d+): \S/u
const BUDGET_LINE = /<!-- budget: (\d+) words/u
const COMMENT_BLOCK = /<!--[\s\S]*?-->/gu
const SUBHEADING = /^#{3,} /u
const LINES_MAX = 100_000
const SECTIONS_MAX = 1_000

const outlineOf = (text: string): Outline => {
  assert(typeof text === 'string')

  const lines = text.split('\n')
  const outline: Outline = { preamble: [], sections: [] }
  let fenced = false

  assert(lines.length <= LINES_MAX)

  for (const line of lines) {
    if (line.startsWith(FENCE)) {
      fenced = !fenced
    } else if (!fenced && line.startsWith(SECTION_HEADING)) {
      outline.sections.push({ body: [], heading: line.trim() })
    } else if (outline.sections.length > 0) {
      outline.sections.at(-1)?.body.push(line)
    } else {
      outline.preamble.push(line)
    }
  }

  assert(outline.sections.length <= SECTIONS_MAX)

  return outline
}

const budgetsOf = (skeletonText: string): Budget[] => {
  assert(skeletonText.length > 0)

  const budgets = outlineOf(skeletonText).sections.map((section) => {
    const found = BUDGET_LINE.exec(section.body.join('\n'))

    assert(found !== null, `${section.heading} has no budget line`)

    return { heading: section.heading, wordsMax: Number(found[1]) }
  })

  assert(budgets.length > 0, 'the skeleton has no section')

  return budgets
}

const wordCountOf = (body: string[]): number => {
  assert(body.length <= LINES_MAX)

  const prose = body
    .filter((line) => !SUBHEADING.test(line))
    .filter((line) => !line.startsWith(TITLE))
    .join('\n')
  const count = prose.split(/\s+/u).filter(Boolean).length

  assert(count >= 0)

  return count
}

const skeletonHeadingOf = (heading: string): string => {
  assert(heading.startsWith(SECTION_HEADING))

  const shape = FLOW_SPEC.test(heading) ? FLOW_SKELETON : heading

  assert(shape.startsWith(SECTION_HEADING))

  return shape
}

const placedOf = (sections: SpecSection[], known: Set<string>): Placed[] => {
  assert(sections.length <= SECTIONS_MAX)
  assert(known.size > 0)

  const seen = new Set<string>()
  const placed: Placed[] = []

  for (const section of sections) {
    const shape = skeletonHeadingOf(section.heading)
    const flowRun = shape === FLOW_SKELETON && placed.at(-1)?.shape === shape
    const repeated = shape !== FLOW_SKELETON && seen.has(shape)

    if (known.has(shape) && !flowRun && !repeated) {
      placed.push({ heading: section.heading, shape })
    }

    seen.add(shape)
  }

  assert(placed.length <= sections.length)

  return placed
}

const orderProblems = (budgets: Budget[], sections: SpecSection[]) => {
  assert(budgets.length > 0)
  assert(sections.length <= SECTIONS_MAX)

  const known = new Set(budgets.map((budget) => budget.heading))
  const placed = placedOf(sections, known)
  const present = new Set(placed.map((one) => one.shape))
  const expected = [...known].filter((shape) => present.has(shape))
  const wrong = placed.findIndex((one, index) => one.shape !== expected[index])
  const heading = placed[wrong]?.heading ?? ''
  const before = expected[wrong]

  if (wrong === -1) {
    return []
  }

  if (before === undefined) {
    return [`The heading "${heading}" is out of the order of the skeleton.`]
  }

  return [
    `The heading "${heading}" comes before "${before}". Put the headings in the order of the skeleton.`,
  ]
}

const missingProblems = (known: string[], shapes: string[]): string[] => {
  assert(known.length > 0)
  assert(shapes.length <= SECTIONS_MAX)

  return known
    .filter((heading) => !shapes.includes(heading))
    .map((heading) => (heading === FLOW_SKELETON ? FLOW_FIRST : heading))
    .map(
      (heading) =>
        `The spec has no heading "${heading}". Copy it from the skeleton.`,
    )
}

const unknownProblems = (known: string[], sections: SpecSection[]) => {
  assert(known.length > 0)
  assert(sections.length <= SECTIONS_MAX)

  return sections
    .filter((section) => !known.includes(skeletonHeadingOf(section.heading)))
    .map(
      (section) => `The heading "${section.heading}" is not in the skeleton.`,
    )
}

const repeatedProblems = (known: string[], shapes: string[]): string[] => {
  assert(known.length > 0)
  assert(shapes.length <= SECTIONS_MAX)

  return known
    .filter((heading) => heading !== FLOW_SKELETON)
    .map((heading) => ({
      count: shapes.filter((one) => one === heading).length,
      heading,
    }))
    .filter((one) => one.count > 1)
    .map(
      (one) =>
        `The heading "${one.heading}" is in the spec ${one.count} times. Keep one.`,
    )
}

const headingProblems = (budgets: Budget[], sections: SpecSection[]) => {
  assert(budgets.length > 0)
  assert(sections.length <= SECTIONS_MAX)

  const known = budgets.map((budget) => budget.heading)
  const shapes = sections.map((section) => skeletonHeadingOf(section.heading))

  return [
    ...missingProblems(known, shapes),
    ...unknownProblems(known, sections),
    ...repeatedProblems(known, shapes),
  ]
}

const flowNumberProblems = (sections: SpecSection[]): string[] => {
  assert(sections.length <= SECTIONS_MAX)

  const unnamed = sections
    .filter((section) => section.heading === FLOW_SKELETON)
    .map(
      () =>
        `The heading "${FLOW_SKELETON}" has no number and no name. Write "## Flow 1: <the name of the flow>".`,
    )
  const flows = sections.filter((section) => FLOW_SPEC.test(section.heading))
  const misnumbered = flows.flatMap((section, index) => {
    const number = Number(FLOW_SPEC.exec(section.heading)?.[1])

    if (number === index + 1) {
      return []
    }

    return [
      `The heading "${section.heading}" has the number ${number}, and the number after ${index} is ${index + 1}.`,
    ]
  })

  assert(misnumbered.length <= flows.length)

  return [...unnamed, ...misnumbered]
}

const budgetProblems = (budgets: Budget[], sections: SpecSection[]) => {
  assert(budgets.length > 0)
  assert(sections.length <= SECTIONS_MAX)

  const wordsMaxOf = new Map(budgets.map((one) => [one.heading, one.wordsMax]))

  return sections.flatMap((section) => {
    const wordsMax = wordsMaxOf.get(skeletonHeadingOf(section.heading))
    const words = wordCountOf(section.body)

    if (wordsMax === undefined) {
      return []
    }

    if (words === 0) {
      return [
        `The section "${section.heading}" has no words. Write the section.`,
      ]
    }

    if (words <= wordsMax) {
      return []
    }

    return [
      `The section "${section.heading}" has ${words} words, and its budget is ${wordsMax}.`,
    ]
  })
}

const preambleProblems = (budgets: Budget[], preamble: string[]) => {
  assert(budgets.length > 0)
  assert(preamble.length <= LINES_MAX)

  const words = wordCountOf(preamble)
  const first = budgets[0]?.heading ?? ''

  if (words === 0) {
    return []
  }

  return [
    `The spec has ${words} words above "${first}". Move them into a section.`,
  ]
}

export const specProblems = (
  skeletonText: string,
  specText: string,
): string[] => {
  assert(skeletonText.includes(SECTION_HEADING))
  assert(typeof specText === 'string')

  const budgets = budgetsOf(skeletonText)
  const outline = outlineOf(specText.replaceAll(COMMENT_BLOCK, ''))
  const problems = [
    ...preambleProblems(budgets, outline.preamble),
    ...headingProblems(budgets, outline.sections),
    ...flowNumberProblems(outline.sections),
    ...orderProblems(budgets, outline.sections),
    ...budgetProblems(budgets, outline.sections),
  ]

  assert(problems.length <= 5 * outline.sections.length + budgets.length + 2)

  return problems
}
