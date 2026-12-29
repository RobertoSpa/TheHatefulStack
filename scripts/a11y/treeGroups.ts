import assert from 'node:assert'
import { type Page } from 'playwright'

type NamelessGroup = { count: number; name: string; type: string }

const HAS_TEXT = /\S/u
const INPUTS =
  'input[type="checkbox"][name]:not([name=""]), input[type="radio"][name]:not([name=""])'

const namelessGroupsOf = async (page: Page): Promise<NamelessGroup[]> => {
  assert(!page.isClosed())

  const holders = await page
    .getByRole('group', { name: HAS_TEXT })
    .or(page.getByRole('radiogroup', { name: HAS_TEXT }))
    .elementHandles()
  // A role locator skips an element that the accessibility tree does not hold.
  const inputs = page
    .getByRole('checkbox')
    .or(page.getByRole('radio'))
    .or(page.getByRole('switch'))
    .and(page.locator(INPUTS))

  return inputs.evaluateAll((elements, named) => {
    const groups = new Map<Node, Map<string, HTMLInputElement[]>>()

    for (const input of elements as HTMLInputElement[]) {
      const owner = input.form ?? input.getRootNode()
      const byKey = groups.get(owner) ?? new Map<string, HTMLInputElement[]>()
      const key = `${input.type} ${input.name}`

      groups.set(owner, byKey)
      byKey.set(key, [...(byKey.get(key) ?? []), input])
    }

    // shortcut: a group element outside a shadow root does not hold the inputs in it, walk the hosts when a route has a shadow root.
    return [...groups.values()]
      .flatMap((byKey) => [...byKey.values()])
      .filter(
        (members) =>
          members.length > 1 &&
          !named.some((holder) =>
            members.every((member) => holder.contains(member)),
          ),
      )
      .flatMap(([first, ...others]) =>
        first === undefined
          ? []
          : [{ count: others.length + 1, name: first.name, type: first.type }],
      )
  }, holders)
}

export const groupProblemsOf = async (
  page: Page,
  path: string,
): Promise<string[]> => {
  assert(path.startsWith('/'))

  const groups = await namelessGroupsOf(page)

  assert(groups.every(({ count }) => count > 1))

  return groups.map(
    ({ count, name, type }) =>
      `the ${count} ${type === 'radio' ? 'radio buttons' : 'checkboxes'} with the name attribute "${name}" of the route ${path} are in no group that has a name. Put them in a fieldset with a legend. Rule FORM-10.`,
  )
}
