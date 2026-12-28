import { linePath, loadLineRoutes, loadRoute } from './route.ts'
import type { LinePick, Mode } from './vehicles.ts'
import { metresBetween } from './walk.ts'

type Place = { lat: number; lng: number }

/** The route of a chosen line, to draw on the map. */
export type Outline = { line: string; mode: Mode; paths: Place[][] }

/** Two directions this close count as the same street, in metres. */
const SAME_STREET = 40
const STEP = 30

/** Adds points to a path, so that no two are far apart. */
function densify(path: Place[]): Place[] {
  return path.flatMap((to, index) => {
    if (index === 0) return [to]
    const from = path[index - 1]
    const steps = Math.max(1, Math.ceil(metresBetween(from, to) / STEP))
    return Array.from({ length: steps }, (_, step) => {
      const share = (step + 1) / steps
      return {
        lat: from.lat + (to.lat - from.lat) * share,
        lng: from.lng + (to.lng - from.lng) * share,
      }
    })
  })
}

/**
 * The parts of a path that go another way than the first path. The rest would be drawn twice,
 * and look like a street that several lines share.
 */
export function partsApart(path: Place[], first: Place[]): Place[][] {
  const others = densify(first)
  const points = densify(path)
  // Comparing latitudes first is cheap, and rules out most points.
  const isNear = (point: Place) =>
    others.some(
      (other) =>
        Math.abs(other.lat - point.lat) < SAME_STREET / 111_000 &&
        metresBetween(point, other) < SAME_STREET,
    )
  const near = points.map(isNear)
  const parts: Place[][] = []
  let part: Place[] = []
  points.forEach((point, index) => {
    // The near points at both ends join the part to the first path.
    if (!near[index] || near[index - 1] === false || near[index + 1] === false) part.push(point)
    if (near[index] && part.length > 1) {
      parts.push(part)
      part = near[index + 1] === false ? [point] : []
    }
  })
  if (part.length > 1) parts.push(part)
  return parts
}

type Way = { direction: number; destination?: string }

async function loadOutline(
  line: string,
  mode: Mode,
  routes: string[],
  ways: Way[],
): Promise<Outline[]> {
  const loaded = await Promise.all(routes.map(loadRoute))
  const [first, ...rest] = ways
    .map(({ direction, destination }) => linePath(loaded, direction, destination))
    .filter((path) => path.length > 0)
  if (!first) return []
  return [{ line, mode, paths: [first, ...rest.flatMap((path) => partsApart(path, first))] }]
}

/** Typed lines get their route in both directions, picks the one to their destination. */
export async function loadOutlines(lines: string[], picks: LinePick[]): Promise<Outline[]> {
  const pickedLines = [...new Set(picks.map(({ line }) => line))].filter(
    (line) => !lines.includes(line),
  )

  async function loadLine(line: string, ways: Way[]) {
    const byMode = new Map<Mode, string[]>()
    for (const [mode, route] of (await loadLineRoutes())[line] ?? []) {
      byMode.set(mode, [...(byMode.get(mode) ?? []), route])
    }
    const found = await Promise.all(
      [...byMode].map(([mode, routes]) => loadOutline(line, mode, routes, ways)),
    )
    return found.flat()
  }

  function loadPicked(line: string) {
    const ways = picks.filter((pick) => pick.line === line)
    const outlines = ways.flatMap(({ outline }) => outline ?? [])
    // Picks from before the map drew routes do not say which ones they have.
    if (outlines.length < ways.length) return loadLine(line, ways.map(({ direction }) => ({ direction })))
    return loadOutline(
      line,
      outlines[0].mode,
      [...new Set(outlines.flatMap(({ routes }) => routes))],
      ways.map(({ direction, outline }) => ({ direction, destination: outline?.destination })),
    )
  }

  // A route that can't be loaded is left out, the others still show.
  const found = await Promise.allSettled([
    ...lines.map((line) => loadLine(line, [{ direction: 1 }, { direction: 2 }])),
    ...pickedLines.map(loadPicked),
  ])
  return found.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
}
