import 'react'

declare module 'react' {
  interface CSSProperties {
    '--mode'?: string
  }
}
