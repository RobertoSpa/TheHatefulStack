import { type AppError } from '@/shared/lib/appError'
import { Boundary, RESETS_MAX } from '@/shared/ui/boundary'
import { Link } from '@/shared/ui/link'

export const NotFoundPage = ({
  report,
}: {
  readonly report: (error: AppError) => void
}) => (
  <Boundary
    level="route"
    report={report}
    resetsMax={RESETS_MAX}
  >
    <meta
      content="noindex"
      name="robots"
    />
    <div className="centered">
      <h1>Page not found</h1>
      <p>No page has this address.</p>
      <Link href="/">Go to the home page</Link>
    </div>
  </Boundary>
)
