import { useEffect, useState } from 'react'
import { linePath, loadRoute } from './route.ts'
import type { LinePick, Mode } from './vehicles.ts'

/** The route of a picked line, to draw on the map. */
export type Outline = { line: string; mode: Mode; path: { lat: number; lng: number }[] }

/** The routes of the picked lines. Those that can't be loaded are left out. */
export function useOutlines(picks: LinePick[]): Outline[] {
  const [outlines, setOutlines] = useState<Outline[]>([])

  useEffect(() => {
    let current = true
    Promise.all(
      picks.map(async ({ line, direction, outline }) => {
        if (!outline) return []
        const { mode, destination, routes } = outline
        try {
          const loaded = await Promise.all(routes.map(loadRoute))
          return [{ line, mode, path: linePath(loaded, direction, destination) }]
        } catch {
          return []
        }
      }),
    ).then((found) => current && setOutlines(found.flat()))
    return () => {
      current = false
    }
  }, [picks])

  return outlines
}
