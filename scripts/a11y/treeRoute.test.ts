import { readRoute } from './treeRoute.ts'
import { type RouteLimits } from './treeShared.ts'
import { setTimeout } from 'node:timers/promises'
import { type Browser, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const LIMITS: RouteLimits = {
  focus: {
    contrast_min: 3,
    obscured_percent_max: 0,
    outline_min_css_px: 4,
    perimeter_min_css_px: 2,
  },
  layout: { cumulative_layout_shift_max: 0 },
  line_length: { max_characters: 80, max_characters_cjk: 40 },
  motion: {
    flashes_per_second_max: 3,
    reduced_motion_duration_ms_max: 200,
    reduced_motion_spatial_allowed: false,
  },
  reflow: { height_css_px: 256, width_css_px: 320, zoom_percent: 400 },
  target: { min_css_px: 44, spacing_css_px: 24 },
  text_spacing: {
    letter_min: 0.12,
    line_height_min: 1.5,
    paragraph_min: 2,
    word_min: 0.16,
  },
}
const RUN_MS_MAX = 60_000
const SLOW_MS = 1_200
const BIG = 'min-width: 44px; min-height: 44px'
const ROW = 'display: flex; width: 200px; height: 44px'

let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch()
}, RUN_MS_MAX)

afterAll(async () => {
  await browser.close()
})

const readingOf = (body: string, limits: Partial<RouteLimits> = {}) =>
  readRoute('/', { ...LIMITS, ...limits }, async (options) => {
    const context = await browser.newContext({
      baseURL: 'http://fixture.test',
      viewport: { height: 600, width: 800 },
      ...options,
    })

    await context.route('**', async (route) => {
      // A synchronous request stops the page for this time, also when its clock is not the real one.
      if (route.request().url().endsWith('/slow')) {
        await setTimeout(SLOW_MS)
      }

      await route.fulfill({
        body: `<!doctype html><meta name="viewport" content="width=device-width"><title>Cart - Shop</title><style>body { background: #fff; color: #000 } button:focus, a:focus, input:focus { outline: 3px solid #036 }</style><body>${body}`,
        contentType: 'text/html; charset=utf-8',
      })
    })

    return context
  })

const problemsOf = async (
  body: string,
  limits: Partial<RouteLimits> = {},
): Promise<string[]> => (await readingOf(body, limits)).problems

// Two inputs that share a name attribute.
const optionsOf = (type: 'checkbox' | 'radio', name: string): string =>
  ['A', 'B']
    .map(
      (text) =>
        `<label style="${ROW}"><input type="${type}" name="${name}"> ${text}</label>`,
    )
    .join('')

describe.concurrent('readRoute', { timeout: RUN_MS_MAX }, () => {
  it('reads the title of the route', async () => {
    expect(await readingOf('<main>Hello</main>')).toStrictEqual({
      problems: [],
      title: 'Cart - Shop',
    })
  })

  it.each([
    ['a target of 44 by 44 pixels', `<button style="${BIG}">Buy</button>`],
    [
      'a small target with a hit area of 44 by 44 pixels',
      '<style>button { all: unset; position: relative; display: block; margin: 40px; width: 20px; height: 20px } button::after { content: ""; position: absolute; inset: -12px }</style><button>B</button>',
    ],
    [
      'a checkbox with a large label',
      '<label style="display: flex; height: 44px; width: 200px"><input type="checkbox"> Agree</label>',
    ],
    [
      'a link in a sentence',
      '<p>Read the <a href="/terms">terms</a> before you buy.</p>',
    ],
    [
      'a target that no pointer gets to before it has focus',
      `<style>button { ${BIG} } button:not(:focus) { position: absolute; min-width: 0; min-height: 0; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%) }</style><button>Skip</button>`,
    ],
    ['a disabled control', '<button disabled>Buy</button>'],
  ])('accepts %s', async (_case, body) => {
    expect(await problemsOf(body)).toStrictEqual([])
  })

  it.each([
    [
      'a target of 20 by 20 pixels',
      '<button aria-label="Buy" style="width: 20px; height: 20px; padding: 0">B</button>',
      'the target button "Buy" of the route / is 20 by 20 CSS pixels, and the minimum is 44 by 44. Rule SIZE-01.',
    ],
    [
      'a target that is 43 pixels high',
      '<button style="width: 100px; height: 43px">Buy</button>',
      'the target button "Buy" of the route / is 100 by 43 CSS pixels, and the minimum is 44 by 44. Rule SIZE-01.',
    ],
    [
      'a link in a list of links',
      '<nav><a href="/a" style="font: 20px/20px monospace">Home</a> | <a href="/b" style="display: inline-block; min-width: 44px; min-height: 44px">Cart</a></nav>',
      'the target a "Home" of the route / is 48 by',
    ],
    [
      'a target that is small on a narrow screen only',
      `<style>button { ${BIG} } @media (max-width: 400px) { button { all: unset; display: block; width: 30px; height: 30px } }</style><button>Go</button>`,
      'the target button "Go" of the route / is 30 by 30 CSS pixels, and the minimum is 44 by 44. Rule SIZE-01.',
    ],
  ])('refuses %s', async (_case, body, problem) => {
    expect(await problemsOf(body)).toContainEqual(
      expect.stringContaining(problem),
    )
  })

  it.each([
    [
      'a link on two lines',
      '<nav style="width: 100px"><i style="display: inline-block; width: 60px"></i><a href="/a" style="font: 16px/60px monospace">abcd ab</a></nav>',
      /^the target a "abcd ab" of the route \/ is \d+ by \d\d CSS pixels/u,
    ],
    [
      'a target of 44 pixels that a panel covers in part',
      `<div style="position: relative"><button style="${BIG}; width: 200px; height: 44px">Buy</button><i style="position: absolute; top: 0; left: 0; width: 200px; height: 17px; background: #ccc"></i></div>`,
      /^the target button "Buy" of the route \/ is 200 by 27 CSS pixels/u,
    ],
  ])('refuses the size of %s', async (_case, body, problem) => {
    expect(await problemsOf(body)).toContainEqual(
      expect.stringMatching(problem),
    )
  })

  it.each([
    [
      'radio buttons in a fieldset with a legend',
      `<fieldset><legend>Size</legend>${optionsOf('radio', 'size')}</fieldset>`,
    ],
    [
      'checkboxes in a fieldset with a legend',
      `<fieldset><legend>Extras</legend>${optionsOf('checkbox', 'extra')}</fieldset>`,
    ],
    [
      'radio buttons in a radiogroup with a label',
      `<div role="radiogroup" aria-label="Size">${optionsOf('radio', 'size')}</div>`,
    ],
    [
      'radio buttons in a group that a heading names',
      `<h2 id="size">Size</h2><div role="group" aria-labelledby="size">${optionsOf('radio', 'size')}</div>`,
    ],
    [
      'radio buttons in a fieldset with no legend, in a fieldset with a legend',
      `<fieldset><legend>Size</legend><fieldset>${optionsOf('radio', 'size')}</fieldset></fieldset>`,
    ],
    [
      'one checkbox with a name attribute',
      `<label style="${ROW}"><input type="checkbox" name="agree"> Agree</label>`,
    ],
    [
      'checkboxes with different name attributes',
      `<label style="${ROW}"><input type="checkbox" name="news"> News</label><label style="${ROW}"><input type="checkbox" name="offers"> Offers</label>`,
    ],
    [
      'checkboxes with an empty name attribute',
      `<label style="${ROW}"><input type="checkbox" name=""> News</label><label style="${ROW}"><input type="checkbox" name=""> Offers</label>`,
    ],
    [
      'one checkbox with the same name attribute in each of two forms',
      `<form><label style="${ROW}"><input type="checkbox" name="agree"> A</label></form><form><label style="${ROW}"><input type="checkbox" name="agree"> B</label></form>`,
    ],
    [
      'radio buttons that the page hides',
      `<div hidden>${optionsOf('radio', 'size')}</div>`,
    ],
  ])('accepts %s', async (_case, body) => {
    expect(await problemsOf(body)).toStrictEqual([])
  })

  it.each([
    ['in no group element', optionsOf('radio', 'size')],
    [
      'in a fieldset with no legend',
      `<fieldset>${optionsOf('radio', 'size')}</fieldset>`,
    ],
    [
      'in a fieldset with an empty legend',
      `<fieldset><legend> </legend>${optionsOf('radio', 'size')}</fieldset>`,
    ],
    [
      'in a radiogroup with no name',
      `<div role="radiogroup">${optionsOf('radio', 'size')}</div>`,
    ],
    [
      'in a region with a name',
      `<section aria-label="Size">${optionsOf('radio', 'size')}</section>`,
    ],
    [
      'when the group with a name holds one of them only',
      `<fieldset><legend>Size</legend><label style="${ROW}"><input type="radio" name="size"> S</label></fieldset><label style="${ROW}"><input type="radio" name="size"> M</label>`,
    ],
  ])('refuses radio buttons %s', async (_case, body) => {
    expect(await problemsOf(body)).toStrictEqual([
      'the 2 radio buttons with the name attribute "size" of the route / are in no group that has a name. Put them in a fieldset with a legend. Rule FORM-10.',
    ])
  })

  it('refuses checkboxes in no group element', async () => {
    expect(await problemsOf(optionsOf('checkbox', 'extra'))).toStrictEqual([
      'the 2 checkboxes with the name attribute "extra" of the route / are in no group that has a name. Put them in a fieldset with a legend. Rule FORM-10.',
    ])
  })

  it('refuses a cut text when a different place cuts the same text on purpose', async () => {
    expect(
      await problemsOf(
        '<div style="overflow: hidden; width: 30px; white-space: nowrap">Add to the cart of the shop today please</div><div style="overflow: hidden; width: 100%; white-space: nowrap; font: 20px monospace">Add to the cart of the shop today please</div>',
      ),
    ).toStrictEqual([
      'the route / cuts the text "Add to the cart of the shop today please" at a zoom of 400 percent. Rule SIZE-03.',
    ])
  })

  it('reads the minimum of a target from the limits', async () => {
    expect(
      await problemsOf(
        '<button style="width: 100px; height: 30px">Buy</button>',
        { target: { min_css_px: 30, spacing_css_px: 24 } },
      ),
    ).toStrictEqual([])
  })

  it('accepts a route that scrolls in one direction at the reflow size', async () => {
    expect(
      await problemsOf('<div style="height: 3000px">Long</div>'),
    ).toStrictEqual([])
  })

  it('refuses a route that scrolls in two directions at the reflow size', async () => {
    expect(
      await problemsOf('<div style="height: 3000px; width: 321px"></div>'),
    ).toStrictEqual([
      'the route / scrolls in two directions at 320 by 256 CSS pixels, because its content is 329 pixels wide. Rule SIZE-02.',
    ])
  })

  it.each([
    [
      'a text that the zoom cuts',
      '<div style="overflow: hidden; width: 100%; white-space: nowrap">The total of the order is 1,234 euros and 56 cents</div>',
      'the route / cuts the text "The total of the order is 1,234 euros an" at a zoom of 400 percent. Rule SIZE-03.',
    ],
    [
      'a text that the text spacing cuts',
      '<div style="overflow: hidden; height: 20px; font: 16px/20px monospace; width: 240px">Total of the order today</div>',
      'the route / cuts the text "Total of the order today" with the text spacing of the user. Rule SIZE-04.',
    ],
  ])('refuses %s', async (_case, body, problem) => {
    expect(await problemsOf(body)).toStrictEqual([problem])
  })

  it.each([
    [
      'a text in a box that scrolls',
      '<div style="overflow: hidden; height: 200px; padding: 8px"><div style="overflow: auto; height: 200px"><p style="height: 900px">One</p><p>Two</p></div></div>',
    ],
    [
      'a text that a closed menu hides on a narrow screen',
      '<style>@media (max-width: 400px) { nav { height: 0; overflow: hidden } }</style><nav>Menu</nav>',
    ],
    [
      'a text for a screen reader only',
      '<span style="position: absolute; width: 1px; height: 1px; overflow: hidden; white-space: nowrap">The total of the order is one thousand two hundred euros and fifty six cents exactly</span>',
    ],
  ])('accepts %s', async (_case, body) => {
    expect(await problemsOf(body)).toStrictEqual([])
  })

  it.each([
    ['80 characters', `${'a'.repeat(39)} ${'b'.repeat(40)}`],
    ['40 Chinese characters', '字'.repeat(40)],
    [
      '80 characters on each of two lines',
      `${'c'.repeat(80)}<br>${'d'.repeat(80)}`,
    ],
  ])('accepts a line of %s', async (_case, text) => {
    expect(
      await problemsOf(`<p style="overflow-wrap: anywhere">${text}</p>`),
    ).toStrictEqual([])
  })

  it.each([
    [
      '81 characters',
      `${'a'.repeat(39)} ${'b'.repeat(20)}<b>${'c'.repeat(21)}</b>`,
      `the text "${'a'.repeat(39)}" of the route / has a line of 81 characters, and the maximum is 80. Rule SIZE-05.`,
    ],
    [
      '41 Chinese characters',
      '字'.repeat(41),
      `the text "${'字'.repeat(40)}" of the route / has a line of 41 characters, and the maximum is 40. Rule SIZE-05.`,
    ],
  ])('refuses a line of %s', async (_case, text, problem) => {
    expect(
      await problemsOf(`<p style="overflow-wrap: anywhere">${text}</p>`),
    ).toStrictEqual([problem])
  })

  it('refuses a layout that moves after the first paint', async () => {
    expect(
      await problemsOf(
        '<p id="p">Total</p><script>new PerformanceObserver(() => { p.style.marginTop = "300px" }).observe({ buffered: true, type: "paint" })</script>',
      ),
    ).toStrictEqual([
      expect.stringMatching(
        /^the route \/ has a layout shift of 0\.\d+, and the maximum is 0\. Rule SIZE-08\.$/u,
      ),
    ])
  })

  it.each([
    ['no indicator', 'outline: none'],
    ['the thin ring of the browser', 'outline: revert'],
    ['an indicator with a low contrast', 'outline: 3px solid #eee'],
    ['an indicator that is 1 pixel thick', 'outline: 1px solid #000'],
  ])('refuses %s on the element that has focus', async (_case, style) => {
    expect(
      await problemsOf(
        `<style>button:focus { ${style} }</style><button style="${BIG}">Buy</button>`,
      ),
    ).toStrictEqual([
      'the route / shows a focus indicator on button "Buy" that is smaller than a perimeter of 2 CSS pixels with a contrast of 3 to 1. Rule FOC-02.',
    ])
  })

  it.each([
    ['a square', ''],
    ['a pill', 'border-radius: 99px'],
    ['a large circle', 'border-radius: 50%; height: 200px; width: 200px'],
    ['an element higher than the window', 'height: 4000px'],
  ])('accepts an indicator of 2 pixels around %s', async (_case, shape) => {
    expect(
      await problemsOf(
        `<style>button:focus { outline: 2px solid #000 }</style><button style="margin: 20px; border: 0; height: 44px; width: 120px; ${shape}">Buy</button>`,
      ),
    ).toStrictEqual([])
  })

  it.each([
    [
      'a ring of 2 pixels on a link that goes from one line to the next',
      '<style>a:focus { outline: 2px solid #000 }</style><p style="width: 200px">Read the <a href="/terms">terms and the conditions of the shop</a> before you buy.</p>',
    ],
    [
      'a focus that changes the background of the element',
      `<style>button { ${BIG}; background: #fff; border: 0 } button:focus { outline: none; background: #036; color: #fff }</style><button>Buy</button>`,
    ],
  ])('accepts %s', async (_case, body) => {
    expect(await problemsOf(body)).toStrictEqual([])
  })

  it('reads the indicator on a route that keeps the browser busy for more than one second', async () => {
    expect(
      await problemsOf(
        `<button style="${BIG}" onfocus="for (let n = 0; n < 6; n += 1) setTimeout(() => { const request = new XMLHttpRequest(); request.open('GET', '/slow', false); request.send() }, n * 10)">Buy</button>`,
      ),
    ).toStrictEqual([])
  })

  it('refuses a sticky header that hides the focus on the way back', async () => {
    expect(
      await problemsOf(
        `<header style="position: sticky; top: 0; height: 200px; background: #ddd"></header>${Array.from({ length: 16 }, (_, index) => `<button style="display: block; ${BIG}">B${index}</button>`).join('')}`,
      ),
    ).toContainEqual(
      expect.stringMatching(
        /^the route \/ hides \d+ percent of button "B\d+" while it has focus, and the maximum is 0\. Rule FOC-03\.$/u,
      ),
    )
  })

  it.each([
    ['with no background', ''],
    [
      'with a transparent color of a new color space',
      '; background: oklch(0 0 0 / 0)',
    ],
  ])(
    'accepts a box %s on top of the element that has focus',
    async (_case, style) => {
      expect(
        await problemsOf(
          `<button style="${BIG}">Buy</button><i style="position: fixed; inset: 0; pointer-events: none${style}"></i>`,
        ),
      ).toStrictEqual([])
    },
  )

  it.each([
    ['outside the window', 'position: absolute; left: -9999px'],
    [
      'in a box of 1 pixel',
      'position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%)',
    ],
  ])('refuses an element %s that gets the focus', async (_case, style) => {
    expect(
      await problemsOf(`<button style="${style}">Skip</button>`),
    ).toContainEqual(expect.stringMatching(/Rule FOC-02\.$/u))
  })

  it('refuses a painted box that lets the pointer through', async () => {
    expect(
      await problemsOf(
        `<button style="${BIG}">Buy</button><i style="position: absolute; top: 0; left: 0; height: 30px; width: 200px; background: #ccc; pointer-events: none"></i>`,
      ),
    ).toContainEqual(expect.stringMatching(/Rule FOC-03\.$/u))
  })

  it.each([
    [
      'a CSS animation',
      '<style>@keyframes in { from { transform: translateX(90px) } } p { animation: in 150ms }</style><p>Total</p>',
      'transform',
    ],
    [
      'a script animation',
      '<p id="p">Total</p><script>p.animate({ translate: ["0", "90px"] }, 150)</script>',
      'translate',
    ],
    [
      'an animation with no end',
      '<style>@keyframes spin { to { rotate: 360deg } } p { animation: spin 1s infinite }</style><p>Total</p>',
      'rotate',
    ],
    [
      'a change of the text size',
      '<style>@keyframes grow { from { font-size: 9px } } p { animation: grow 150ms; position: absolute }</style><p>Total</p>',
      'fontSize',
    ],
  ])(
    'refuses %s that moves in the reduced run',
    async (_case, body, property) => {
      expect(await problemsOf(body)).toContain(
        `the route / animates the ${property} of p in the reduced run, which moves it in space. Rule MOT-02.`,
      )
    },
  )

  it('refuses a smooth scroll in the reduced run', async () => {
    expect(
      await problemsOf('<style>html { scroll-behavior: smooth }</style>'),
    ).toStrictEqual([
      'the route / scrolls smoothly in the reduced run, which moves the page in space. Rule MOT-02.',
    ])
  })

  it('accepts a movement that the reduced run replaces with a short opacity change', async () => {
    expect(
      await problemsOf(
        '<style>@keyframes in { from { opacity: 0; transform: translateX(90px) } } @keyframes fade { from { opacity: 0 } } p { animation: in 400ms } @media (prefers-reduced-motion: reduce) { p { animation: fade 200ms } }</style><p>Total</p>',
      ),
    ).toStrictEqual([])
  })

  it('accepts a spatial movement in the reduced run if the limits allow it', async () => {
    expect(
      await problemsOf(
        '<style>@keyframes in { from { rotate: 90deg } } i { animation: in 150ms; display: block }</style><i></i>',
        {
          motion: { ...LIMITS.motion, reduced_motion_spatial_allowed: true },
        },
      ),
    ).toStrictEqual([])
  })

  it('refuses a reduced run that turns an opacity change off', async () => {
    expect(
      await problemsOf(
        '<style>@keyframes in { from { opacity: 0 } } p { animation: in 150ms } @media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important } }</style><p>Total</p>',
      ),
    ).toStrictEqual([
      'the route / removes the opacity change of p in the reduced run. Rule MOT-03.',
    ])
  })

  it('refuses an opacity change of 201 ms in the reduced run', async () => {
    expect(
      await problemsOf(
        '<style>@keyframes in { from { opacity: 0 } } p { animation: in 201ms }</style><p>Total</p>',
      ),
    ).toStrictEqual([
      'the route / changes the opacity of p for 201 ms in the reduced run, and the maximum is 200 ms. Rule MOT-03.',
    ])
  })

  it('refuses an opacity change with no end in the reduced run', async () => {
    expect(
      await problemsOf(
        '<style>@keyframes pulse { from { opacity: 0.5 } } p { animation: pulse 100ms infinite }</style><p>Total</p>',
      ),
    ).toStrictEqual([
      'the route / changes the opacity of p with no end in the reduced run, and the maximum is 200 ms. Rule MOT-03.',
    ])
  })

  it('reads a color change that starts with the focus', async () => {
    expect(
      await problemsOf(
        `<style>button { ${BIG}; background: #fff; transition: background-color 300ms } button:focus { background: #ccf }</style><button>Buy</button>`,
      ),
    ).toStrictEqual([
      'the route / changes the backgroundColor of button for 300 ms in the reduced run, and the maximum is 200 ms. Rule MOT-03.',
    ])
  })
})
