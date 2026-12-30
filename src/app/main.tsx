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
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'

const HomePage = lazy(async () => {
  const { HomePage: page } = await import('@/pages/home/ui/homePage')

  return { default: page }
})

const root = document.querySelector('#root')

assert(root !== null, 'index.html has an element with the id root')

const routeOf = () => window.location.pathname

const mount = (release: string): void => {
  const reporter = createReporter(release)
  const report = (error: AppError): void => {
    reporter.report(error, routeOf())
  }

  listen(reporter, window, routeOf)

  createRoot(root).render(
    <StrictMode>
      <Boundary
        level="root"
        report={report}
        resetsMax={RESETS_MAX}
      >
        <main>
          <Suspense fallback={null}>
            <HomePage report={report} />
          </Suspense>
        </main>
      </Boundary>
    </StrictMode>,
  )
}

const environment = parseEnvironment()

if (environment.ok) {
  mount(environment.value.mode)
} else {
  createReporter('unknown').report(environment.error, routeOf())
  root.textContent = messageOf(environment.error.code)
}
