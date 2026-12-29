import { type FocusPage, openRoute, walkFocus } from './focus.ts'
import { waitForFrames } from './fuzz.ts'
import { type OpenContext, type RouteLimits } from './treeShared.ts'
import assert from 'node:assert'
import { type CDPSession } from 'playwright'

type Motion = { durationMs: number; element: string; properties: string[] }
type MotionRun = { isSmoothScroll: boolean; motions: Motion[] }

// An animation of one frame shows no change over time. A reset such as 0.01ms has this length.
const FRAME_MS = 17
const SPATIAL =
  /^(?:backgroundPosition|border.*width|bottom|columnGap|cssOffset|d$|flex|fontSize|gap|grid|height|inset|left|letterSpacing|lineHeight|margin|max|min|offset.|padding|perspective|right|rotate|rowGap|scale|top|transform|translate|width|wordSpacing|zoom)/iu
const FEEDBACK = /^(?:fill|opacity|stroke)$|color$/iu

const motionOf = async (session: CDPSession, id: string): Promise<Motion> => {
  const { remoteObject } = await session.send('Animation.resolveAnimation', {
    animationId: id,
  })

  assert(remoteObject.objectId !== undefined)

  const { result } = await session.send('Runtime.callFunctionOn', {
    functionDeclaration: function (this: Animation): Motion {
      const effect = this.effect as KeyframeEffect
      const frames = effect.getKeyframes()
      const { target } = effect
      const names = new Set(frames.flatMap((frame) => Object.keys(frame)))

      for (const name of ['composite', 'computedOffset', 'easing', 'offset']) {
        names.delete(name)
      }

      return {
        durationMs: Number(effect.getComputedTiming().activeDuration),
        element: `${target?.localName ?? 'an element'}${[...(target?.classList ?? [])].map((name) => `.${name}`).join('')}${effect.pseudoElement ?? ''}`,
        properties: [...names].filter(
          (name) =>
            frames.length === 1 ||
            new Set(frames.map((frame) => frame[name])).size > 1,
        ),
      }
    }.toString(),
    objectId: remoteObject.objectId,
    returnByValue: true,
  })

  const motion = result.value as Omit<Motion, 'durationMs'> & {
    durationMs: null | number
  }

  // JSON has no Infinity, so an animation with no end comes back as null.
  return {
    ...motion,
    durationMs: motion.durationMs ?? Number.POSITIVE_INFINITY,
  }
}

const isSmoothScrollOf = ({ page }: FocusPage): Promise<boolean> =>
  page.evaluate(
    () =>
      getComputedStyle(document.documentElement).scrollBehavior === 'smooth',
  )

// shortcut: a movement that a script draws on each frame is no animation of the browser, compare positions when a route draws one.
const runOf = async (
  path: string,
  reducedMotion: 'no-preference' | 'reduce',
  openContext: OpenContext,
): Promise<MotionRun> => {
  const context = await openContext({ reducedMotion, serviceWorkers: 'block' })
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  const ids = new Set<string>()
  const motions: Motion[] = []

  session.on('Animation.animationStarted', ({ animation }) => {
    ids.add(animation.id)
  })
  await session.send('Animation.enable')

  const focusPage = await openRoute(page, path)

  // A color change of the focus starts only when the element gets the focus.
  await walkFocus(focusPage, 'Tab', () => waitForFrames(page))
  await waitForFrames(page)

  const isSmoothScroll = await isSmoothScrollOf(focusPage)

  // One at a time, because the browser releases an animation when it gives the next one.
  for (const id of ids) {
    motions.push(await motionOf(session, id))
  }

  await context.close()

  return {
    isSmoothScroll,
    motions: motions.filter(({ durationMs }) => durationMs >= FRAME_MS),
  }
}

const spatialProblems = (path: string, reduced: MotionRun): string[] => [
  ...(reduced.isSmoothScroll
    ? [
        `the route ${path} scrolls smoothly in the reduced run, which moves the page in space. Rule MOT-02.`,
      ]
    : []),
  ...reduced.motions.flatMap(({ element, properties }) =>
    properties
      .filter((property) => SPATIAL.test(property))
      .map(
        (property) =>
          `the route ${path} animates the ${property} of ${element} in the reduced run, which moves it in space. Rule MOT-02.`,
      ),
  ),
]

const feedbackOf = ({ motions }: MotionRun) =>
  motions.flatMap(({ durationMs, element, properties }) =>
    properties
      .filter((property) => FEEDBACK.test(property))
      .map((property) => ({ durationMs, name: `${property} of ${element}` })),
  )

const feedbackProblems = (
  path: string,
  full: MotionRun,
  reduced: MotionRun,
  durationMsMax: number,
): string[] => {
  assert(durationMsMax >= FRAME_MS)

  const kept = feedbackOf(reduced)
  const names = new Set(kept.map(({ name }) => name))
  const removed = feedbackOf(full).filter(({ name }) => !names.has(name))

  return [
    ...removed.map(({ name }) => {
      const [property, element] = name.split(' of ')

      return `the route ${path} removes the ${property} change of ${element} in the reduced run. Rule MOT-03.`
    }),
    ...kept
      .filter(({ durationMs }) => durationMs > durationMsMax)
      .map(
        ({ durationMs, name }) =>
          `the route ${path} changes the ${name} ${Number.isFinite(durationMs) ? `for ${durationMs} ms` : 'with no end'} in the reduced run, and the maximum is ${durationMsMax} ms. Rule MOT-03.`,
      ),
  ]
}

export const motionProblemsOf = async (
  path: string,
  { motion }: RouteLimits,
  openContext: OpenContext,
): Promise<string[]> => {
  const [full, reduced] = await Promise.all([
    runOf(path, 'no-preference', openContext),
    runOf(path, 'reduce', openContext),
  ])

  return [
    ...(motion.reduced_motion_spatial_allowed
      ? []
      : spatialProblems(path, reduced)),
    ...feedbackProblems(
      path,
      full,
      reduced,
      motion.reduced_motion_duration_ms_max,
    ),
  ]
}
