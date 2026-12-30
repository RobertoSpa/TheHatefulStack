import { type ReactNode } from 'react'

export const Link = ({
  children,
  href,
}: {
  readonly children: ReactNode
  readonly href: string
}) => <a href={href}>{children}</a>
