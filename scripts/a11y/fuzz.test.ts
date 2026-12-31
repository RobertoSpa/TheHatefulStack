import { fuzzRoute } from './fuzz.ts'
import { type FuzzSettings } from './fuzzShared.ts'
import { type Browser, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const SETTINGS: FuzzSettings = {
  contrastMin: 3,
  invariants: [
    'focus_stays_in_the_document',
    'focus_is_never_on_the_body',
    'focus_is_always_visible',
    'escape_always_leaves_a_modal',
    'tab_order_matches_the_golden_file',
    'no_state_has_no_exit',
  ],
  keys: [
    'Tab',
    'Shift+Tab',
    'Enter',
    'Space',
    'Escape',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Home',
    'End',
  ],
  seed: 1,
  stepsCount: 80,
}
const RUN_MS_MAX = 120_000

let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch()
}, RUN_MS_MAX)

afterAll(async () => {
  await browser.close()
})

const problemsOf = async (
  body: string,
  golden: string,
  settings: Partial<FuzzSettings> = {},
): Promise<string[]> => {
  const context = await browser.newContext({
    baseURL: 'http://fixture.test',
    reducedMotion: 'reduce',
    viewport: { height: 600, width: 800 },
  })

  await context.route('**', async (route) => {
    await route.fulfill({
      body: `<!doctype html><title>Fixture</title><body>${body}`,
      contentType: 'text/html',
    })
  })

  const problems = await fuzzRoute(context, '/', golden, {
    ...SETTINGS,
    ...settings,
  })

  await context.close()

  return problems
}

describe.concurrent('fuzzRoute', { timeout: RUN_MS_MAX }, () => {
  it.each([
    [
      'links, a field and a select',
      '<a href="/cart">Cart</a><label>Mail <input></label><label>Size <select><option>S<option>M</select></label><button>Buy</button>',
      '- link "Cart"\n- textbox "Mail"\n- combobox "Size"\n- button "Buy"',
    ],
    [
      'controls that have a value and a state',
      '<label>Mail <input value="a@b.c"></label><label>Agree <input type="checkbox" checked></label><div tabindex="0">Terms</div>',
      '- textbox "Mail"\n- checkbox "Agree"\n- "text: Terms"',
    ],
    ['no element that gets the focus', '<main>Hello</main>', '[]'],
    [
      'a modal that Escape closes',
      '<button onclick="document.querySelector(\'dialog\').showModal()">Open</button><dialog><button>Accept</button></dialog>',
      '- button "Open"',
    ],
    [
      'a link that opens a route of the app',
      '<a href="/cart" onclick="event.preventDefault(); history.pushState({}, \'\', \'/cart\')">Cart</a><button>Buy</button>',
      '- link "Cart"\n- button "Buy"',
    ],
    [
      'a form that opens a route after an answer of the server',
      "<form onsubmit=\"event.preventDefault(); fetch('/x').then(() => history.pushState({}, '', '/done'))\"><label>Mail <input></label><button>Send</button></form>",
      '- textbox "Mail"\n- button "Send"',
    ],
    [
      'a route that opens a different path while it loads',
      '<button>Buy</button><script>history.replaceState({}, "", "/home")</script>',
      '- button "Buy"',
    ],
    [
      'a modal that is not visible after Escape',
      '<button onclick="m.style.visibility = \'visible\'; m.querySelector(\'button\').focus()">Open</button><div id="m" style="visibility: hidden" role="dialog" aria-modal="true" aria-label="Note" onkeydown="if (event.key === \'Escape\') { m.previousElementSibling.focus(); m.style.visibility = \'hidden\' }"><button>Accept</button></div>',
      '- button "Open"',
    ],
    [
      'a date field, which has more than one Tab stop',
      '<label>Day <input type="date"></label><button>Buy</button>',
      '- textbox "Day"\n- button "Buy"',
    ],
    [
      'two buttons in one shadow root',
      '<div id="host"></div><script>host.attachShadow({ mode: "open" }).innerHTML = "<button>One</button><button>Two</button>"</script>',
      '- button "One"\n- button "Two"',
    ],
    [
      'a modal with a list that closes on the first Escape',
      '<button onclick="document.querySelector(\'dialog\').showModal()">Open</button><dialog><button onkeydown="if (event.key === \'Escape\' && !list.hidden) { event.preventDefault(); list.hidden = true }" onfocus="list.hidden = false">Pick</button><p id="list" hidden>List</p></dialog>',
      '- button "Open"',
    ],
  ])('gives no problem for %s', async (_case, body, golden) => {
    expect(await problemsOf(body, golden)).toStrictEqual([])
  })

  it.each([
    [
      'one element that keeps the focus',
      '<button>Buy</button><textarea aria-label="Code" onkeydown="if (event.key === \'Tab\') event.preventDefault()"></textarea>',
      '- button "Buy"\n- textbox "Code"',
      'the route / keeps the focus on textbox "Code". Tab, Shift+Tab, and Escape do not leave it. Rule KEY-02.',
    ],
    [
      'two elements that pass the focus to each other',
      '<button>Buy</button><button id="a" onkeydown="if (event.key === \'Tab\') { event.preventDefault(); b.focus() }">One</button><button id="b" onkeydown="if (event.key === \'Tab\') { event.preventDefault(); a.focus() }">Two</button>',
      '- button "Buy"\n- button "One"\n- button "Two"',
      'the route / keeps the focus on button "One". Tab, Shift+Tab, and Escape do not leave it. Rule KEY-02.',
    ],
    [
      'an element that keeps the focus only after Enter',
      '<textarea aria-label="Code" onkeydown="if (event.key === \'Enter\') this.edit = true; if (event.key === \'Tab\' && this.edit) event.preventDefault()"></textarea>',
      '- textbox "Code"',
      'the route / keeps the focus on textbox "Code". Tab, Shift+Tab, and Escape do not leave it. Rule KEY-02.',
    ],
  ])('refuses %s', async (_case, body, golden, problem) => {
    expect(await problemsOf(body, golden)).toContain(problem)
  })

  it('refuses a modal that ignores Escape', async () => {
    expect(
      await problemsOf(
        '<button onclick="m.hidden = false; m.querySelector(\'button\').focus()">Open</button><div id="m" hidden role="dialog" aria-modal="true" aria-label="Note"><button>Accept</button></div>',
        '- button "Open"',
      ),
    ).toContainEqual(
      expect.stringMatching(
        /^the route \/ keeps a modal open after Escape\. .*Rule KEY-05\.$/u,
      ),
    )
  })

  it('refuses a modal that does not return the focus', async () => {
    expect(
      await problemsOf(
        '<button onclick="m.hidden = false; m.querySelector(\'button\').focus()">Open</button><div id="m" hidden role="dialog" aria-modal="true" aria-label="Note" onkeydown="if (event.key === \'Escape\') { m.hidden = true; other.focus() }"><button>Accept</button></div><button id="other">Other</button>',
        '- button "Open"\n- button "Other"',
      ),
    ).toContainEqual(
      expect.stringMatching(
        /^the route \/ closes a modal and does not return the focus to the element that opened it\. .*Rule KEY-05\.$/u,
      ),
    )
  })

  it.each([
    ['no indicator', 'button:focus { outline: none }'],
    [
      'an indicator with a low contrast',
      'button:focus { outline: 3px solid #eee }',
    ],
    [
      'content on top of the element',
      'button { position: absolute; top: 40px; left: 40px } i { position: fixed; inset: 0; background: #ccc }',
    ],
  ])('refuses %s', async (_case, style) => {
    expect(
      await problemsOf(
        `<style>body { background: #fff } ${style}</style><button>Buy</button><i></i>`,
        '- button "Buy"',
      ),
    ).toStrictEqual([
      'the route / shows no focus indicator with a contrast of 3 to 1 on button "Buy". Rule FOC-02.',
    ])
  })

  it.each([
    ['on each frame', 'requestAnimationFrame(draw)'],
    ['with a timer', 'setTimeout(draw, 45)'],
  ])(
    'refuses each missing indicator on a route that draws two colors in turn %s',
    async (_case, next) => {
      const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

      expect(
        await problemsOf(
          `<style>button:focus { outline: none }</style>${names.map((name) => `<button>${name}</button>`).join('')}<canvas id="c"></canvas><script>let n = 0; const draw = () => { n += 1; const p = c.getContext("2d"); p.fillStyle = n % 2 ? "#000" : "#fff"; p.fillRect(0, 0, 300, 150); ${next} }; draw()</script>`,
          names.map((name) => `- button "${name}"`).join('\n'),
          { keys: ['Escape'] },
        ),
      ).toStrictEqual(
        names.map(
          (name) =>
            `the route / shows no focus indicator with a contrast of 3 to 1 on button "${name}". Rule FOC-02.`,
        ),
      )
    },
  )

  it('refuses a focus that sends a form when the random keys do not get to it', async () => {
    expect(
      await problemsOf(
        '<button type="button">Buy</button><form action="/cart"><label>Mail <input onfocus="this.form.requestSubmit()"></label></form>',
        '- button "Buy"\n- textbox "Mail"',
        { keys: ['Escape'] },
      ),
    ).toContainEqual(
      expect.stringMatching(
        /^the route \/ sends a form when the focus moves\. .*Rule FOC-04\.$/u,
      ),
    )
  })

  it('accepts the indicator of a label that is far from its control', async () => {
    expect(
      await problemsOf(
        '<style>input { opacity: 0; position: absolute } input:focus + label { outline: 2px solid #036 }</style><input type="checkbox" id="c"><label for="c" style="margin-left: 200px">Agree</label>',
        '- checkbox "Agree"',
      ),
    ).toStrictEqual([])
  })

  it('starts no blur action while it reads the indicator', async () => {
    expect(
      await problemsOf(
        '<button onblur="this.remove()">Buy</button>',
        '- button "Buy"',
        { keys: ['Escape'] },
      ),
    ).toStrictEqual([])
  })

  it('refuses a focus that falls on the body', async () => {
    expect(
      await problemsOf(
        '<button onclick="this.remove()">Delete</button><button>Help</button>',
        '- button "Delete"\n- button "Help"',
      ),
    ).toContainEqual(
      expect.stringMatching(
        /^the route \/ moves the focus to the body\. .*Rule KEY-01\.$/u,
      ),
    )
  })

  it('refuses a focus order that differs from the golden file', async () => {
    expect(
      await problemsOf(
        '<button>Buy</button><a href="/cart">Cart</a>',
        '- link "Cart"\n- button "Buy"',
      ),
    ).toStrictEqual([
      'the route / has a different focus order: line 1 of the golden file is "- link "Cart"", and the page gives "- button "Buy"". Rule FOC-01.',
    ])
  })

  it.each([
    [
      'a focus that opens a route',
      '<button>Buy</button><a href="/cart" onfocus="history.pushState({}, \'\', \'/cart\')">Cart</a>',
      '- button "Buy"\n- link "Cart"',
      'FOC-04',
    ],
    [
      'a focus that sends a form',
      '<button type="button">Buy</button><form action="/cart"><label>Mail <input onfocus="this.form.requestSubmit()"></label></form>',
      '- button "Buy"\n- textbox "Mail"',
      'FOC-04',
    ],
    [
      'a focus that changes a value',
      '<button>Buy</button><label>Count <input value="0" onfocus="this.value = Number(this.value) + 1"></label>',
      '- button "Buy"\n- textbox "Count"',
      'FOC-04',
    ],
    [
      'a value that opens a route',
      '<label>Page <select onchange="location.href = \'/other\'"><option>One<option>Two</select></label>',
      '- combobox "Page"',
      'FOC-05',
    ],
    [
      'a route that opens with no key',
      '<button>Buy</button><script>let n = 0; if (location.pathname === "/") setInterval(() => { n += 1; history.pushState({}, "", "/other-" + n) }, 700)</script>',
      '- button "Buy"',
      'CON-05',
    ],
  ])('refuses %s', async (_case, body, golden, rule) => {
    expect(await problemsOf(body, golden)).toContainEqual(
      expect.stringMatching(new RegExp(`Rule ${rule}\\.$`, 'u')),
    )
  })

  it('gives the same problems on a second run', async () => {
    const body =
      '<button onclick="this.remove()">Delete</button><a href="/x">X</a>'
    const golden = '- button "Delete"\n- link "X"'

    expect(await problemsOf(body, golden)).toStrictEqual(
      await problemsOf(body, golden),
    )
  })

  it('gives a different step for a different seed', async () => {
    const body =
      '<button onclick="this.remove()">Delete</button><button>Help</button>'
    const golden = '- button "Delete"\n- button "Help"'

    expect(await problemsOf(body, golden, { seed: 1 })).not.toStrictEqual(
      await problemsOf(body, golden, { seed: 2 }),
    )
  })

  it.each([
    [
      'a request of a script',
      "<button onclick=\"fetch('/buy', { method: 'POST' }).catch(() => {})\">Buy</button>",
    ],
    [
      'a form that opens a new window',
      '<form method="post" action="/buy" target="_blank"><button>Buy</button></form>',
    ],
  ])('sends no change to the server with %s', async (_case, body) => {
    const sent: string[] = []
    const context = await browser.newContext({ baseURL: 'http://fixture.test' })

    await context.route('**', async (route) => {
      sent.push(route.request().method())
      await route.fulfill({
        body,
        contentType: 'text/html',
      })
    })

    await fuzzRoute(context, '/', '- button "Buy"', SETTINGS)
    await context.close()

    expect(new Set(sent)).toStrictEqual(new Set(['GET']))
  })
})
