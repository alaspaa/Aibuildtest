import type { Vehicle } from './vehicles.ts'

/** Latitude, longitude and kilometres from the start of the path. */
type PathPoint = [lat: number, lng: number, km: number]

/** One file per route, made by scripts/build-routes.mjs from HSL's timetable. */
export type RouteData = {
  stops: Record<string, [name: string, lat: number, lng: number]>
  dates: string[]
  paths: Record<string, PathPoint[]>
  patterns: {
    direction: number
    stops: string[]
    /** Kilometres along the path to each stop. */
    distances: number[]
    shape: string
    /** Maps a start time to the days it runs, as one bit for each of the dates. */
    starts: Record<string, number>
  }[]
}

export type Stop = { id: string; name: string; lat: number; lng: number }

/** What a vehicle has left of its trip. */
export type TripAhead = {
  /** The next stop and those after it. Holds only the next stop when the rest are not known. */
  stops: Stop[]
  /** From the vehicle to the last stop. Empty when not known. */
  path: { lat: number; lng: number }[]
}

async function fetchJson(file: string) {
  const response = await fetch(`./routes/${encodeURIComponent(file)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${file} answered ${response.status}`)
  return response.json()
}

async function fetchRoute(id: string): Promise<RouteData> {
  const route = await fetchJson(`${id}.json`)
  if (route) return route
  // Some trips, such as those to a depot, use a route that the timetable does not list.
  return { stops: (await fetchJson('_stops.json')) ?? {}, dates: [], paths: {}, patterns: [] }
}

const loaded = new Map<string, Promise<RouteData>>()

export function loadRoute(id: string): Promise<RouteData> {
  let route = loaded.get(id)
  if (!route) {
    route = fetchRoute(id)
    route.catch(() => loaded.delete(id))
    loaded.set(id, route)
  }
  return route
}

/** The part of a path between two distances, with its ends placed exactly. */
function slicePath(path: PathPoint[], from: number, to: number): PathPoint[] {
  const pointAt = (km: number): PathPoint => {
    const after = path.findIndex((point) => point[2] >= km)
    if (after === -1) return path[path.length - 1]
    if (after === 0) return path[0]
    const [latA, lngA, kmA] = path[after - 1]
    const [latB, lngB, kmB] = path[after]
    const share = (km - kmA) / (kmB - kmA)
    return [latA + (latB - latA) * share, lngA + (lngB - lngA) * share, km]
  }
  return [pointAt(from), ...path.filter(([, , km]) => km > from && km < to), pointAt(to)]
}

/** How far along a path its closest point to the vehicle is, in kilometres. */
function closestDistance(path: PathPoint[], { lat, lng }: Vehicle): number {
  // A degree of longitude is shorter than one of latitude.
  const narrowing = Math.cos((lat * Math.PI) / 180)
  let closest = path[0][2]
  let smallestGap = Infinity
  for (let i = 1; i < path.length; i++) {
    const [latA, lngA, kmA] = path[i - 1]
    const [latB, lngB, kmB] = path[i]
    const x = (lngB - lngA) * narrowing
    const y = latB - latA
    const px = (lng - lngA) * narrowing
    const py = lat - latA
    const length = x * x + y * y
    const share = length === 0 ? 0 : Math.min(1, Math.max(0, (px * x + py * y) / length))
    const gap = Math.hypot(px - share * x, py - share * y)
    if (gap < smallestGap) {
      smallestGap = gap
      closest = kmA + (kmB - kmA) * share
    }
  }
  return closest
}

export function tripAhead(route: RouteData, vehicle: Vehicle): TripAhead {
  const { direction, start, day, nextStop } = vehicle
  if (!route.stops[nextStop]) return { stops: [], path: [] }
  const candidates = route.patterns.filter(
    (pattern) => pattern.direction === direction && pattern.stops.includes(nextStop),
  )
  // Trips on one route can take different ways, so look for this very trip first.
  const dayBit = route.dates.includes(day) ? 1 << route.dates.indexOf(day) : 0
  const pattern =
    candidates.find(({ starts }) => (starts[start] ?? 0) & dayBit) ?? candidates[0]

  const next = pattern ? pattern.stops.indexOf(nextStop) : 0
  const ids = pattern ? pattern.stops.slice(next) : [nextStop]
  const stops = ids.map((id) => {
    const [name, lat, lng] = route.stops[id]
    return { id, name, lat, lng }
  })
  if (!pattern) return { stops, path: [] }

  // The vehicle is between its previous and next stop. Looking only there keeps
  // the line right where a route passes the same street twice.
  const { distances } = pattern
  const path = route.paths[pattern.shape]
  const leg = slicePath(path, distances[Math.max(0, next - 1)], distances[next])
  const ahead = slicePath(path, closestDistance(leg, vehicle), distances[distances.length - 1])
  return { stops, path: ahead.map(([lat, lng]) => ({ lat, lng })) }
}
