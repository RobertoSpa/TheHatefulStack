import { type Outcome } from '../gates.ts'
import { exists, readText } from '../io.ts'
import { markupProblems } from './markupChecks.ts'
import { type Policy } from './policyChecks.ts'
import assert from 'node:assert'
import { globSync } from 'node:fs'

const INDEX_PATH = 'index.html'
const BUILD_DIRECTORY = 'dist'
const BUILT_PAGES = `${BUILD_DIRECTORY}/**/*.html`
const ZOOM_BLOCKERS = ['user-scalable=no', 'user-scalable=0', 'maximum-scale']

const zoomProblems = (html: string): string[] => {
  assert(typeof html === 'string')
  assert(html.length > 0)

  const problems: string[] = []

  for (const blocker of ZOOM_BLOCKERS) {
    if (html.includes(blocker)) {
      problems.push(
        `${INDEX_PATH} holds ${blocker}, which blocks the zoom of the browser. Rule SIZE-07.`,
      )
    }
  }

  assert(problems.length <= ZOOM_BLOCKERS.length)

  return problems
}

const builtMarkupOutcome = async (rules: string[]): Promise<Outcome> => {
  assert(rules.length > 0)

  if (!exists(BUILD_DIRECTORY)) {
    return {
      notes: [
        `${BUILD_DIRECTORY} is missing, so html-validate did not run. Run pnpm build first.`,
      ],
      problems: [],
    }
  }

  const files = globSync(BUILT_PAGES).toSorted()

  if (files.length === 0) {
    return {
      notes: [],
      problems: [`${BUILD_DIRECTORY} holds no HTML file. Rule UI-07.`],
    }
  }

  const problems = await Promise.all(
    files.map((file) => markupProblems(file, readText(file), rules)),
  )

  assert(problems.length === files.length)

  return {
    notes: [
      `html-validate read ${files.join(', ')} with ${rules.length} rules`,
    ],
    problems: problems.flat(),
  }
}

export const checkStatic = async (policy: Policy): Promise<Outcome> => {
  assert(policy.eslint_jsx_a11y.length > 0)
  assert(Array.isArray(policy.gates))

  if (!exists(INDEX_PATH)) {
    return { notes: [], problems: [`${INDEX_PATH} is missing.`] }
  }

  const markup = await builtMarkupOutcome(policy.markup.rules_required)

  return {
    notes: [
      `${policy.eslint_jsx_a11y.length} jsx-a11y rules run in pnpm lint`,
      ...markup.notes,
    ],
    problems: [...zoomProblems(readText(INDEX_PATH)), ...markup.problems],
  }
}
