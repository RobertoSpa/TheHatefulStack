import assert from 'node:assert'

export type Report = {
  readonly files: Record<string, { readonly mutants: readonly Mutant[] }>
}

type Mutant = {
  readonly location: { readonly start: { readonly line: number } }
  readonly mutatorName: string
  readonly status: string
}

type Verdict = { readonly lines: string[]; readonly ok: boolean }

const TIMEOUT_PERCENT_MAX = 2
const TESTED = new Set(['Killed', 'Survived', 'Timeout'])

export const checkTimeouts = (report: Report): Verdict => {
  assert(typeof report.files === 'object', 'a Stryker report has files')

  const tested = Object.entries(report.files).flatMap(([path, file]) =>
    file.mutants
      .filter((mutant) => TESTED.has(mutant.status))
      .map((mutant) => ({ ...mutant, path })),
  )
  const timeouts = tested.filter((mutant) => mutant.status === 'Timeout')

  assert(timeouts.length <= tested.length, 'a timeout is a tested mutant')

  return {
    lines: [
      `${timeouts.length} of ${tested.length} tested mutants timed out, the limit is ${TIMEOUT_PERCENT_MAX}%`,
      ...timeouts.map(
        (mutant) =>
          `${mutant.path}:${mutant.location.start.line} ${mutant.mutatorName}`,
      ),
    ],
    ok: timeouts.length * 100 <= TIMEOUT_PERCENT_MAX * tested.length,
  }
}
