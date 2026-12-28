import { useEffect, useState } from 'react'
import { loadOutlines } from './outlines.ts'
import type { Outline } from './outlines.ts'
import type { LinePick } from './vehicles.ts'

/** The routes of the chosen lines. */
export function useOutlines(lines: string[], picks: LinePick[]): Outline[] {
  const [outlines, setOutlines] = useState<Outline[]>([])

  useEffect(() => {
    let current = true
    loadOutlines(lines, picks).then((found) => current && setOutlines(found))
    return () => {
      current = false
    }
  }, [lines, picks])

  return outlines
}
