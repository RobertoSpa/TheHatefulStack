import { type virtual as reader } from '@guidepup/virtual-screen-reader'
import assert from 'node:assert'
import { fileURLToPath } from 'node:url'
import { type Page } from 'playwright'

export const READER = '@guidepup/virtual-screen-reader'
const READER_FILE = fileURLToPath(
  import.meta.resolve('@guidepup/virtual-screen-reader/browser.js'),
)
const READER_PATH = '/virtual-screen-reader.js'
const LAST_PHRASE = 'end of document'
const PHRASES_MAX = 10_000

// The page imports the reader from its own origin, because its script policy refuses each other origin.
export const announcementOf = async (
  page: Page,
  route: string,
): Promise<string[]> => {
  assert(route.startsWith('/'))

  await page.route(`**${READER_PATH}`, (request) =>
    request.fulfill({ contentType: 'text/javascript', path: READER_FILE }),
  )
  await page.goto(route, { waitUntil: 'networkidle' })

  const module = await page.evaluateHandle<{ virtual: typeof reader }>(
    `import('${READER_PATH}')`,
  )
  const phrases = await module.evaluate(
    async ({ virtual }, { last, phrasesMax }) => {
      await virtual.start({ container: document.body })

      for (let count = 1; count < phrasesMax; count += 1) {
        const phrase = await virtual.lastSpokenPhrase()

        // A text of the page can be the same as the last phrase, and its node is then not the body.
        if (phrase === last && virtual.activeNode === document.body) {
          break
        }

        await virtual.next()
      }

      const log = await virtual.spokenPhraseLog()

      await virtual.stop()

      return log
    },
    { last: LAST_PHRASE, phrasesMax: PHRASES_MAX },
  )

  assert(
    phrases.at(-1) === LAST_PHRASE,
    `${READER} did not get to the end of ${route} in ${PHRASES_MAX} phrases`,
  )

  return phrases
}
