import assert from 'node:assert'

const WORDS = /[\p{L}\p{N}]+/gu

// No key of the policy holds the product name, so a word that each title shares is the product.
const productProblems = (titles: string[]): string[] => {
  assert(titles.length > 1)

  const [first, ...others] = titles.map(
    (title) => new Set(title.toLowerCase().match(WORDS)),
  )
  const hasProduct = [...(first ?? [])].some((word) =>
    others.every((words) => words.has(word)),
  )

  return hasProduct
    ? []
    : [
        'the titles of the routes share no word, so no title names the product. Rule NAME-07.',
      ]
}

const repeatedProblems = (routes: Array<[string, string]>): string[] => {
  const pathsByTitle = new Map<string, string[]>()

  assert(routes.length > 1)

  for (const [path, title] of routes) {
    pathsByTitle.set(title, [...(pathsByTitle.get(title) ?? []), path])
  }

  return [...pathsByTitle]
    .filter(([, paths]) => paths.length > 1)
    .map(
      ([title, paths]) =>
        `the routes ${paths.join(' and ')} have the same title "${title}", so the title does not name the route. Rule NAME-07.`,
    )
}

// The key is the path of the route.
export const titleProblems = (titles: Record<string, string>): string[] => {
  const routes = Object.entries(titles).map(
    ([path, title]): [string, string] => [path, title.trim()],
  )

  assert(routes.length > 0)

  const empty = routes.filter(([, title]) => title === '')

  if (empty.length > 0) {
    return empty.map(
      ([path]) => `the route ${path} has no title. Rule NAME-07.`,
    )
  }

  return routes.length === 1
    ? []
    : [
        ...repeatedProblems(routes),
        ...productProblems(routes.map(([, title]) => title)),
      ]
}
