import { groupStops } from './stops.ts'
import type { MapStop } from './stops.ts'
import type { Mode, Vehicle } from './vehicles.ts'

/** Latitude, longitude and kilometres from the start of the path. */
type PathPoint = [lat: number, lng: number, km: number]

type Place = { lat: number; lng: number }

/** One file per route, made by scripts/build-routes.mjs from HSL's timetable. */
export type RouteData = {
  /** The number or letters on the vehicles. Missing for routes outside the timetable. */
  line?: string
  stops: Record<string, [name: string, lat: number, lng: number]>
  dates: string[]
  paths: Record<string, PathPoint[]>
  patterns: {
    direction: number
    stops: string[]
    /** Kilometres along the path to each stop. */
    distances: number[]
    shape: string
    /** Lists of minutes from a trip's start to each stop. */
    minutes: number[][]
    /**
     * Start time to the trips that leave then: the days they run, as one bit for each of
     * the dates, which list of minutes they keep to, and a 1 when they leave after midnight,
     * on the day after the one they count to.
     */
    trips: Record<string, [days: number, minutes: number, pastMidnight?: 1][]>
  }[]
}

export type Stop = {
  id: string
  name: string
  lat: number
  lng: number
  /** When the vehicle should be there, such as "09:22". Null when not known. */
  time: string | null
}

/** What a vehicle has left of its trip. */
export type TripAhead = {
  /** The next stop and those after it. Holds only the next stop when the rest are not known. */
  stops: Stop[]
  /** From the vehicle to the last stop. Empty when not known. */
  path: Place[]
}

async function fetchJson(file: string) {
  // The build's id makes browsers fetch the files anew after each publish.
  const response = await fetch(`./timetable/v1/${encodeURIComponent(file)}?build=${__BUILD_ID__}`)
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

/** The stops with departures in the coming days, as the map shows them. */
export async function loadStops(): Promise<MapStop[]> {
  const stops: Record<
    string,
    [name: string, lat: number, lng: number, mode?: Mode, routes?: string[]]
  > = (await fetchJson('_stops.json')) ?? {}
  return groupStops(
    Object.entries(stops).flatMap(([id, [name, lat, lng, mode, routes = []]]) =>
      mode ? [{ id, name, lat, lng, mode, routes }] : [],
    ),
  )
}

type LineRoutes = Record<string, [mode: Mode, route: string][]>
let lineRoutes: Promise<LineRoutes> | null = null

/** The routes of every line, by the line's name in capitals. */
export function loadLineRoutes(): Promise<LineRoutes> {
  if (!lineRoutes) {
    lineRoutes = fetchJson('_lines.json').then((lines) => lines ?? {})
    lineRoutes.catch(() => (lineRoutes = null))
  }
  return lineRoutes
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

/** The timetable's time, moved by how late or early the vehicle is now. */
function estimate(start: string, minutes: number, delay: number): string {
  const [hour, minute] = start.split(':').map(Number)
  // Rounded down, because being early for a bus is better than missing it.
  const total = Math.floor(hour * 60 + minute + minutes + delay / 60)
  const ofDay = ((total % 1440) + 1440) % 1440
  return [Math.floor(ofDay / 60), ofDay % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

export function tripAhead(route: RouteData, vehicle: Vehicle): TripAhead {
  const { direction, start, day, nextStop } = vehicle
  if (!route.stops[nextStop]) return { stops: [], path: [] }
  const candidates = route.patterns.filter(
    (pattern) => pattern.direction === direction && pattern.stops.includes(nextStop),
  )
  // Trips on one route can take different ways, so look for this very trip first.
  const dayBit = route.dates.includes(day) ? 1 << route.dates.indexOf(day) : 0
  const findTrip = ({ trips }: RouteData['patterns'][number]) =>
    trips[start]?.find(([days]) => days & dayBit)
  const pattern = candidates.find(findTrip) ?? candidates[0]

  const next = pattern ? pattern.stops.indexOf(nextStop) : 0
  const ids = pattern ? pattern.stops.slice(next) : [nextStop]
  const trip = pattern && findTrip(pattern)
  const minutes = trip && pattern.minutes[trip[1]]
  // A vehicle that waits at its first stop is early, but still leaves on time.
  const delay = next === 0 ? Math.max(0, vehicle.delay ?? 0) : (vehicle.delay ?? 0)
  const stops = ids.map((id, index) => {
    const [name, lat, lng] = route.stops[id]
    const time = minutes ? estimate(start, minutes[next + index], delay) : null
    return { id, name, lat, lng, time }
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

/**
 * The way that most trips of a line take in a direction, to one destination if it is given.
 * Empty when there are none.
 */
export function linePath(routes: RouteData[], direction: number, destination?: string): Place[] {
  let path: PathPoint[] = []
  let mostTrips = 0
  for (const { stops, paths, patterns } of routes) {
    for (const pattern of patterns) {
      const [name] = stops[pattern.stops[pattern.stops.length - 1]]
      const trips = Object.keys(pattern.trips).length
      if (pattern.direction !== direction || trips <= mostTrips) continue
      if (destination !== undefined && name !== destination) continue
      path = paths[pattern.shape]
      mostTrips = trips
    }
  }
  return path.map(([lat, lng]) => ({ lat, lng }))
}
