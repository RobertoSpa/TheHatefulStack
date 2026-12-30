import { type AppError } from '@/shared/lib/appError'
import { Boundary, RESETS_MAX } from '@/shared/ui/boundary'

export const HomePage = ({
  report,
}: {
  readonly report: (error: AppError) => void
}) => (
  <Boundary
    level="route"
    report={report}
    resetsMax={RESETS_MAX}
  >
    <div className="centered">
      <h1>Starter page</h1>
      <p>
        This page is a placeholder. Replace it with the first page of your
        project.
      </p>
      <p>
        Edit <code>src/pages/home/ui/homePage.tsx</code>
      </p>
    </div>
  </Boundary>
)
