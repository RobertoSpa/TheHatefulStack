import { focusProblemsOf } from './treeFocus.ts'
import { readFullSize, reflowProblemsOf } from './treeLayout.ts'
import { motionProblemsOf } from './treeMotion.ts'
import {
  type OpenContext,
  type RouteLimits,
  type RouteReading,
} from './treeShared.ts'
import assert from 'node:assert'

// The rules of the gate tree that a browser run decides on any route.
export const readRoute = async (
  path: string,
  limits: RouteLimits,
  openContext: OpenContext,
): Promise<RouteReading> => {
  assert(path.startsWith('/'))
  assert(limits.target.min_css_px > 0)

  const [fullSize, ...others] = await Promise.all([
    readFullSize(path, limits, openContext),
    reflowProblemsOf(path, limits, openContext),
    focusProblemsOf(path, limits, openContext),
    motionProblemsOf(path, limits, openContext),
  ])
  // A target that is small at the two sizes of the window gives one line.
  const problems = [...new Set([...fullSize.problems, ...others.flat()])]

  return { problems, title: fullSize.title }
}
