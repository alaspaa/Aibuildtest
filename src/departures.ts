import type { RouteData } from './route.ts'
import { isRail } from './stops.ts'
import type { MapStop } from './stops.ts'

/** A line that leaves from a stop towards one destination. */
export type StopLine = {
  line: string
  destination: string
  /** The next departures, such as "09:22". */
  times: string[]
  /** How many times it leaves in the coming hours. */
  departures: number
}

/** One of the directions to leave a stop in. */
export type Way = {
  /** The direction's number at stations, or the id of the stop on that side of the street. */
  id: string
  /** Its main destinations. */
  label: string
  lines: StopLine[]
}

const MAX_TIMES = 3
const DAY_MINUTES = 24 * 60
/** Lines that leave later than this are left out. */
export const HOURS_AHEAD = 6

const helsinkiTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Helsinki',
  dateStyle: 'short',
  timeStyle: 'short',
})

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

const toTime = (minutes: number) =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, '0')).join(':')

/**
 * The lines that leave from any of the stops soon, the soonest first, in both directions
 * unless one is given. Null when the timetable is too old.
 */
export function linesAt(
  stopIds: string[],
  routes: RouteData[],
  now: number,
  direction?: number,
): StopLine[] | null {
  const [today, time] = helsinkiTime.format(now).split(' ')
  if (!routes.some(({ dates }) => dates.includes(today))) return null
  const found = new Map<string, { line: string; destination: string; departures: Set<number> }>()

  for (const { line, stops, dates, patterns } of routes) {
    if (!line || !dates.includes(today)) continue
    // Minutes are counted from the start of the first date.
    const from = dates.indexOf(today) * DAY_MINUTES + toMinutes(time)
    const until = from + HOURS_AHEAD * 60
    for (const pattern of patterns) {
      if (direction !== undefined && pattern.direction !== direction) continue
      const destination = stops[pattern.stops[pattern.stops.length - 1]][0]
      pattern.stops.forEach((id, index) => {
        // Nothing leaves from the last stop.
        if (!stopIds.includes(id) || index === pattern.stops.length - 1) return
        const key = `${line}|${destination}`
        if (!found.has(key)) found.set(key, { line, destination, departures: new Set() })
        const { departures } = found.get(key)!
        for (const [start, trips] of Object.entries(pattern.trips)) {
          for (const [days, minutes, pastMidnight = 0] of trips) {
            const sinceMidnight =
              toMinutes(start) + pastMidnight * DAY_MINUTES + pattern.minutes[minutes][index]
            for (let i = 0; i < dates.length; i++) {
              const departure = i * DAY_MINUTES + sinceMidnight
              if (days & (1 << i) && departure >= from && departure <= until) {
                departures.add(departure)
              }
            }
          }
        }
      })
    }
  }

  return [...found.values()]
    .map(({ line, destination, departures }) => ({
      line,
      destination,
      count: departures.size,
      next: [...departures].sort((a, b) => a - b).slice(0, MAX_TIMES),
    }))
    .filter(({ next }) => next.length > 0)
    .sort((a, b) => a.next[0] - b.next[0] || a.line.localeCompare(b.line, 'fi', { numeric: true }))
    .map(({ line, destination, next, count }) => ({
      line,
      destination,
      times: next.map(toTime),
      departures: count,
    }))
}

const MAX_LABELS = 2

/**
 * The two destinations with the most departures, without those that other directions reach
 * too, such as Helsinki for ring trains. Sorted by name, so that they stay in place.
 */
function labelFor(lines: StopLine[], others: StopLine[]): string {
  const shared = new Set(others.map(({ destination }) => destination))
  const own = lines.filter(({ destination }) => !shared.has(destination))
  const departures = new Map<string, number>()
  for (const line of own.length > 0 ? own : lines) {
    departures.set(line.destination, (departures.get(line.destination) ?? 0) + line.departures)
  }
  return [...departures]
    .sort(([nameA, a], [nameB, b]) => b - a || nameA.localeCompare(nameB, 'fi'))
    .slice(0, MAX_LABELS)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b, 'fi'))
    .join(', ')
}

/**
 * The directions in which something leaves from a stop soon. Trains can use any platform,
 * so stations go by the trip's direction, and streets by the side that the stop is on.
 */
export function waysFrom(stop: MapStop, routes: RouteData[], now: number): Way[] | null {
  const ids = stop.parts.map(({ id }) => id)
  const ways = isRail(stop.mode)
    ? [1, 2].map((direction) => ({
        id: String(direction),
        lines: linesAt(ids, routes, now, direction),
      }))
    : ids.map((id) => ({ id, lines: linesAt([id], routes, now) }))
  return ways.reduce<Way[] | null>((all, { id, lines }) => {
    if (!all || !lines) return null
    const others = ways.flatMap((way) => (way.id === id ? [] : (way.lines ?? [])))
    return lines.length > 0 ? [...all, { id, label: labelFor(lines, others), lines }] : all
  }, [])
}
