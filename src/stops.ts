import type { Vehicle } from './vehicles.ts'

/** One file per route, made by scripts/build-stops.mjs from HSL's timetable. */
export type RouteStops = {
  names: Record<string, string>
  dates: string[]
  /** Starts maps a start time to the days it runs, as one bit for each of the dates. */
  patterns: { direction: number; stops: string[]; starts: Record<string, number> }[]
}

export type UpcomingStop = { id: string; name: string }

async function fetchJson(file: string) {
  const response = await fetch(`./stops/${encodeURIComponent(file)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${file} answered ${response.status}`)
  return response.json()
}

async function fetchRoute(route: string): Promise<RouteStops> {
  const stops = await fetchJson(`${route}.json`)
  if (stops) return stops
  // Some trips, such as those to a depot, use a route that the timetable does not list.
  return { names: (await fetchJson('_names.json')) ?? {}, dates: [], patterns: [] }
}

const loaded = new Map<string, Promise<RouteStops>>()

export function loadRoute(route: string): Promise<RouteStops> {
  let stops = loaded.get(route)
  if (!stops) {
    stops = fetchRoute(route)
    stops.catch(() => loaded.delete(route))
    loaded.set(route, stops)
  }
  return stops
}

/** The next stop and those after it. Holds only the next stop when the rest are not known. */
export function upcomingStops(
  { names, dates, patterns }: RouteStops,
  { direction, start, day, nextStop }: Vehicle,
): UpcomingStop[] {
  if (!names[nextStop]) return []
  const candidates = patterns.filter(
    (pattern) => pattern.direction === direction && pattern.stops.includes(nextStop),
  )
  // Trips on one route can take different ways, so look for this very trip first.
  const dayBit = dates.includes(day) ? 1 << dates.indexOf(day) : 0
  const pattern =
    candidates.find(({ starts }) => (starts[start] ?? 0) & dayBit) ?? candidates[0]
  const ids = pattern ? pattern.stops.slice(pattern.stops.indexOf(nextStop)) : [nextStop]
  return ids.map((id) => ({ id, name: names[id] }))
}
