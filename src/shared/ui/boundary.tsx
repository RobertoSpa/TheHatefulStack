import { type AppError, messageOf } from '../lib/appError.ts'
import { assert } from '../lib/assert.ts'
import { toAppError } from '../parse/appError.ts'
import { Component, type ReactNode } from 'react'

export const RESETS_MAX = 3
export const FALLBACK_TEXT =
  'The page cannot load. Reload the page, or try again later.'

type Level = 'root' | 'route' | 'widget'

type Props = {
  readonly children: ReactNode
  readonly level: Level
  readonly report: (error: AppError) => void
  readonly resetsMax: number
}

type State = { resets: number; status: Status }

type Status =
  | { readonly error: AppError; readonly kind: 'failed' }
  | { readonly kind: 'alive' }
  | { readonly kind: 'escalated' }

export class Boundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { resets: 0, status: { kind: 'alive' } }
  }

  static getDerivedStateFromError(caught: Error): Pick<State, 'status'> {
    return {
      status: { error: toAppError(caught, 'render'), kind: 'failed' },
    }
  }

  componentDidCatch(caught: Error): void {
    assert(this.props.level.length > 0, 'a boundary has a level')

    this.props.report(toAppError(caught, this.props.level))
  }

  handleReset = (): void => {
    assert(this.state.status.kind === 'failed', 'a reset follows an error')
    assert(
      this.state.resets <= this.props.resetsMax,
      'the resets stay in the limit',
    )

    if (this.state.resets < this.props.resetsMax) {
      this.setState((state) => ({
        resets: state.resets + 1,
        status: { kind: 'alive' },
      }))

      return
    }

    this.setState({ status: { kind: 'escalated' } })
  }

  render(): ReactNode {
    const { status } = this.state
    const { level, resetsMax } = this.props

    if (status.kind === 'alive') {
      return this.props.children
    }

    if (status.kind === 'escalated') {
      if (level === 'root') {
        return <p role="alert">{FALLBACK_TEXT}</p>
      }

      throw new Error(`the ${level} boundary passed ${resetsMax} resets`)
    }

    return (
      <div role="alert">
        <p>{messageOf(status.error.code)}</p>
        <button
          onClick={this.handleReset}
          type="button"
        >
          Retry
        </button>
      </div>
    )
  }
}
