import { type Policy } from './policyChecks.ts'
import { type BrowserContext, type BrowserContextOptions } from 'playwright'

export type OpenContext = (
  options: BrowserContextOptions,
) => Promise<BrowserContext>

export type RouteLimits = Pick<
  Policy,
  | 'focus'
  | 'layout'
  | 'line_length'
  | 'motion'
  | 'reflow'
  | 'target'
  | 'text_spacing'
>

export type RouteReading = { problems: string[]; title: string }
