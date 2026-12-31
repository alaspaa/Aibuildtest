export const MODES = [
  { id: 'bus', label: 'Bus', color: '#007ac9', topics: ['bus', 'ubus'] },
  { id: 'tram', label: 'Tram', color: '#00805a', topics: ['tram'] },
  { id: 'metro', label: 'Metro', color: '#ca4000', topics: ['metro'] },
  { id: 'train', label: 'Train', color: '#8c4799', topics: ['train'] },
  { id: 'ferry', label: 'Ferry', color: '#00707f', topics: ['ferry'] },
] as const

export type Mode = (typeof MODES)[number]['id']

export type Vehicle = {
  id: string
  mode: Mode
  line: string
  lat: number
  lng: number
  heading: number | null
  destination: string
  route: string
  direction: number
  /** When the trip started by the timetable: "2026-12-24" and "09:22". */
  day: string
  start: string
  /** A stop's id, or empty when the vehicle has none left. */
  nextStop: string
  /** Metres per second. */
  speed: number | null
  /** Seconds behind schedule, negative when ahead. The metro does not report it. */
  delay: number | null
  seenAt: number
}

export type Bounds = { west: number; south: number; east: number; north: number }

const HOUR_MS = 60 * 60 * 1000
const MAX_TRIP_AGE = 12 * HOUR_MS

/**
 * Whether a trip started too long ago to still be running. Now and then a vehicle is stuck
 * in the feed: it is reported every second, but in the same place, on a trip from days ago.
 */
function isLongOver(day: string, start: string, now: number): boolean {
  // Finnish time is a few hours ahead of this, which does not matter here.
  const started = Date.parse(`${day}T${start}Z`)
  // Trips after midnight belong to the day before.
  const nextDay = start < '05:00' ? 24 * HOUR_MS : 0
  return now - started - nextDay > MAX_TRIP_AGE
}

/** Reads one HFP vehicle position message. Returns null for anything that can't go on the map. */
export function parseVehicle(topic: string, payload: string, now: number): Vehicle | null {
  const [topicMode, operator, vehicle, route, direction, destination, start, nextStop] = topic
    .split('/')
    // After /hfp/v2/journey/ongoing/vp/
    .slice(6)
  const mode = MODES.find(({ topics }) => (topics as readonly string[]).includes(topicMode))
  if (!mode) return null
  try {
    const { desi, lat, long, hdg, spd, dl, oday } = JSON.parse(payload).VP
    if (typeof lat !== 'number' || typeof long !== 'number') return null
    if (isLongOver(String(oday ?? ''), start ?? '', now)) return null
    return {
      id: `${operator}/${vehicle}`,
      mode: mode.id,
      line: String(desi ?? ''),
      lat,
      lng: long,
      heading: typeof hdg === 'number' ? hdg : null,
      destination: destination ?? '',
      route: route ?? '',
      direction: Number(direction),
      day: String(oday ?? ''),
      start: start ?? '',
      nextStop: nextStop ?? '',
      speed: typeof spd === 'number' ? spd : null,
      // The feed counts the other way: its negative numbers mean late.
      delay: typeof dl === 'number' ? 0 - dl : null,
      seenAt: now,
    }
  } catch {
    return null
  }
}

/** "7, m1" becomes ["7", "M1"]. An empty list means every line. */
export function parseLines(text: string): string[] {
  return [...new Set(text.toUpperCase().split(/[\s,]+/))].filter(Boolean)
}

/** Turns a space typed after a line into a separator: "7 " becomes "7, ". */
export function separateLines(text: string): string {
  return text.trimStart().replace(/[\s,]*\s[\s,]*/g, ', ')
}

export function describeDelay(delay: number): string {
  const minutes = Math.round(Math.abs(delay) / 60)
  if (minutes === 0) return 'On time'
  const amount =
    minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  return `${amount} ${delay > 0 ? 'late' : 'early'}`
}

/** A line in one direction, as picked at a stop or from a vehicle. */
export type LinePick = {
  line: string
  /** 1 or 2, as in the live feed and the timetable. */
  direction: number
  /** Where that leads, such as "East" or the last stop. */
  towards: string
  /** What it takes to draw its route. Missing in picks saved before the map drew them. */
  outline?: { mode: Mode; destination: string; routes: string[] }
}

/**
 * Chosen lines show whatever the types are: typed ones in both directions, picks in theirs.
 * Without either, every line of the chosen types shows.
 */
export function isShown(
  vehicle: Vehicle,
  modes: readonly Mode[],
  lines: readonly string[],
  picks: readonly LinePick[],
) {
  if (lines.length === 0 && picks.length === 0) return modes.includes(vehicle.mode)
  const name = vehicle.line.toUpperCase()
  return (
    lines.includes(name) ||
    picks.some(({ line, direction }) => line === name && direction === vehicle.direction)
  )
}

/** The types to ask the feed for, so that every vehicle to show is among them. */
export function modesToLoad(
  modes: readonly Mode[],
  lines: readonly string[],
  picks: readonly LinePick[],
): readonly Mode[] {
  if (lines.length === 0 && picks.length === 0) return modes
  const picked = picks.flatMap(({ outline }) => outline?.mode ?? [])
  // A typed line can be of any type.
  if (lines.length > 0 || picked.length < picks.length) return MODES.map(({ id }) => id)
  return [...new Set(picked)]
}

export function isInside(
  { lat, lng }: { lat: number; lng: number },
  { west, south, east, north }: Bounds,
) {
  return lat >= south && lat <= north && lng >= west && lng <= east
}

const MAX_SMALL_CELLS = 30
const MAX_LARGE_CELLS = 9
/** Skips messages about moves under roughly 100 metres, which are most of the traffic. */
const LARGE_MOVES = ['0', '1', '2', '3']

/**
 * The feed's geohash: whole degrees, then one level per decimal holding a digit of each.
 * Latitude 60.17 and longitude 24.94 are "60;24/19/74".
 */
function cells(bounds: Bounds, decimals: 1 | 2, max: number): string[] | null {
  const scale = 10 ** decimals
  const south = Math.floor(bounds.south * scale)
  const north = Math.floor(bounds.north * scale)
  const west = Math.floor(bounds.west * scale)
  const east = Math.floor(bounds.east * scale)
  if ((north - south + 1) * (east - west + 1) > max) return null

  const result: string[] = []
  for (let lat = south; lat <= north; lat++) {
    for (let lng = west; lng <= east; lng++) {
      const latDigits = String(lat % scale).padStart(decimals, '0')
      const lngDigits = String(lng % scale).padStart(decimals, '0')
      const pairs = [...latDigits].map((digit, i) => digit + lngDigits[i])
      result.push([`${Math.floor(lat / scale)};${Math.floor(lng / scale)}`, ...pairs].join('/'))
    }
  }
  return result
}

/** Every update of one vehicle, wherever it is. */
export function vehicleTopic(id: string) {
  // The id is "<operator>/<vehicle>", as in the feed.
  return `/hfp/v2/journey/ongoing/vp/+/${id}/#`
}

/**
 * Subscribes only to what the screen shows, to save the phone's data and battery.
 * Zoomed in, every update is received. Zoomed out, only moves large enough to notice.
 */
export function topicsFor(bounds: Bounds, modes: readonly Mode[]): string[] {
  const small = cells(bounds, 2, MAX_SMALL_CELLS)
  const areas = small ?? cells(bounds, 1, MAX_LARGE_CELLS)
  const levels = small ? ['+'] : LARGE_MOVES
  const modeTopics =
    modes.length === MODES.length
      ? ['+']
      : MODES.filter(({ id }) => modes.includes(id)).flatMap(({ topics }) => [...topics])

  return modeTopics.flatMap((mode) =>
    levels.flatMap((level) => {
      // Operator, vehicle, route, direction, headsign, start time and next stop can be anything.
      const prefix = `/hfp/v2/journey/ongoing/vp/${mode}/+/+/+/+/+/+/+/${level}`
      return areas ? areas.map((area) => `${prefix}/${area}/#`) : [`${prefix}/#`]
    }),
  )
}
