import {
  create as createReporter,
  listen,
} from '../shared/infrastructure/report.ts'
import { type AppError, messageOf } from '../shared/lib/appError.ts'
import { assert } from '../shared/lib/assert.ts'
import { parseEnvironment } from '../shared/parse/environment.ts'
import { Boundary, RESETS_MAX } from '../shared/ui/boundary.tsx'
import 'virtual:tokens.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

const HOME_PATHS = ['/', '/index.html']

const root = document.querySelector('#root')

assert(root !== null, 'index.html has an element with the id root')

const routeOf = () => window.location.pathname

const loadHome = async () => {
  const { HomePage } = await import('@/pages/home/ui/homePage')

  return HomePage
}

const loadNotFound = async () => {
  const { NotFoundPage } = await import('@/pages/notFound/ui/notFoundPage')

  return NotFoundPage
}

const mount = async (release: string): Promise<void> => {
  const reporter = createReporter(release)
  const report = (error: AppError): void => {
    reporter.report(error, routeOf())
  }

  listen(reporter, window, routeOf)

  const isHome = HOME_PATHS.includes(routeOf())

  if (!isHome) {
    document.title = `Page not found - ${document.title}`
  }

  // The static fallback of index.html stays on the screen if this file does not load.
  const Page = await (isHome ? loadHome() : loadNotFound())

  createRoot(root).render(
    <StrictMode>
      <Boundary
        level="root"
        report={report}
        resetsMax={RESETS_MAX}
      >
        <main>
          <Page report={report} />
        </main>
      </Boundary>
    </StrictMode>,
  )
}

const environment = parseEnvironment()

if (environment.ok) {
  await mount(environment.value.mode)
} else {
  createReporter('unknown').report(environment.error, routeOf())
  root.textContent = messageOf(environment.error.code)
}
