import type { RouteData } from './route.ts'
import { isRail } from './stops.ts'
import type { MapStop } from './stops.ts'

/** A line that leaves from a stop towards one destination. */
export type StopLine = {
  line: string
  /** 1 or 2. */
  direction: number
  destination: string
  /** The next departures, such as "09:22". */
  times: string[]
  /** How many times it leaves in the coming hours. */
  departures: number
  /** The destination's longitude. */
  lng: number
}

/** One of the directions to leave a stop in. */
export type Way = {
  /** The direction's number at stations, or the id of the stop on that side of the street. */
  id: string
  /** Its main destinations, or east and west for the metro. */
  label: string
  lines: StopLine[]
}

const MAX_TIMES = 2
const DAY_MINUTES = 24 * 60
/** Lines that leave later than this are left out. */
export const HOURS_AHEAD = 6
/** When the last trips of the night have left. Those count to the evening before. */
const DAY_STARTS = 4 * 60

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

type Departure = {
  line: string
  direction: number
  destination: string
  lng: number
  /** Minutes from the start of the timetable's first date. */
  minute: number
}

/** Every departure from any of the stops, on all dates of the timetable, in no order. */
function* departuresFrom(stopIds: string[], routes: RouteData[]): Generator<Departure> {
  for (const { line, stops, dates, patterns } of routes) {
    if (!line) continue
    for (const { direction, stops: ids, minutes, trips } of patterns) {
      const [destination, , lng] = stops[ids[ids.length - 1]]
      for (const [index, id] of ids.entries()) {
        // Nothing leaves from the last stop.
        if (!stopIds.includes(id) || index === ids.length - 1) continue
        for (const [start, sameStart] of Object.entries(trips)) {
          for (const [days, list, pastMidnight = 0] of sameStart) {
            const sinceMidnight =
              toMinutes(start) + pastMidnight * DAY_MINUTES + minutes[list][index]
            for (let day = 0; day < dates.length; day++) {
              if (!(days & (1 << day))) continue
              yield { line, direction, destination, lng, minute: day * DAY_MINUTES + sinceMidnight }
            }
          }
        }
      }
    }
  }
}

/** The time in minutes, counted like the departures. Null when the timetable is too old. */
function minuteOf(now: number, routes: RouteData[]): number | null {
  const [today, time] = helsinkiTime.format(now).split(' ')
  // All routes come from the same timetable. Those outside it have no dates.
  const day = routes.find(({ dates }) => dates.includes(today))?.dates.indexOf(today)
  return day === undefined ? null : day * DAY_MINUTES + toMinutes(time)
}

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
  const from = minuteOf(now, routes)
  if (from === null) return null
  const until = from + HOURS_AHEAD * 60
  const found = new Map<string, Omit<Departure, 'minute'> & { departures: Set<number> }>()
  for (const { minute, ...line } of departuresFrom(stopIds, routes)) {
    if (minute < from || minute > until) continue
    if (direction !== undefined && line.direction !== direction) continue
    const key = `${line.line}|${line.direction}|${line.destination}`
    if (!found.has(key)) found.set(key, { ...line, departures: new Set() })
    found.get(key)!.departures.add(minute)
  }

  return [...found.values()]
    .map(({ line, direction, destination, lng, departures }) => ({
      line,
      direction,
      destination,
      lng,
      count: departures.size,
      next: [...departures].sort((a, b) => a - b).slice(0, MAX_TIMES),
    }))
    .filter(({ next }) => next.length > 0)
    .sort((a, b) => a.next[0] - b.next[0] || a.line.localeCompare(b.line, 'fi', { numeric: true }))
    .map(({ line, direction, destination, lng, next, count }) => ({
      line,
      direction,
      destination,
      lng,
      times: next.map(toTime),
      departures: count,
    }))
}

export type Schedule = {
  /** The day it is for, such as "2026-12-24". */
  date: string
  departures: { time: string; past: boolean }[]
}

/** All of today's departures of one line to one destination, with the night after it. */
export function scheduleAt(
  stopIds: string[],
  routes: RouteData[],
  now: number,
  line: Pick<StopLine, 'line' | 'direction' | 'destination'>,
): Schedule | null {
  const current = minuteOf(now, routes)
  if (current === null) return null
  const day = Math.floor((current - DAY_STARTS) / DAY_MINUTES)
  const from = day * DAY_MINUTES + DAY_STARTS
  const minutes = new Set<number>()
  for (const departure of departuresFrom(stopIds, routes)) {
    if (
      departure.line === line.line &&
      departure.direction === line.direction &&
      departure.destination === line.destination &&
      departure.minute >= from &&
      departure.minute < from + DAY_MINUTES
    ) {
      minutes.add(departure.minute)
    }
  }
  const [date] = helsinkiTime.format(now - DAY_STARTS * 60_000).split(' ')
  return {
    date,
    departures: [...minutes]
      .sort((a, b) => a - b)
      .map((minute) => ({ time: toTime(minute), past: minute < current })),
  }
}

const MAX_LABELS = 2

/** The two destinations with the most departures. Sorted by name, so that they stay in place. */
function labelFor(lines: StopLine[]): string {
  const departures = new Map<string, number>()
  for (const line of lines) {
    departures.set(line.destination, (departures.get(line.destination) ?? 0) + line.departures)
  }
  return [...departures]
    .sort(([nameA, a], [nameB, b]) => b - a || nameA.localeCompare(nameB, 'fi'))
    .slice(0, MAX_LABELS)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b, 'fi'))
    .join(', ')
}

export const METRO_LABELS: Record<string, string> = { 1: 'East', 2: 'West' }

const averageLng = (lines: StopLine[]) =>
  lines.reduce((sum, { lng, departures }) => sum + lng * departures, 0) /
  lines.reduce((sum, { departures }) => sum + departures, 0)

/**
 * The directions in which something leaves from a stop soon. Trains can use any platform,
 * so stations go by the trip's direction, and streets by the side that the stop is on.
 * The way that leads further west comes first, as on a map.
 */
export function waysFrom(stop: MapStop, routes: RouteData[], now: number): Way[] | null {
  const ids = stop.parts.map(({ id }) => id)
  const ways = isRail(stop.mode)
    ? [1, 2].map((direction) => ({
        id: String(direction),
        lines: linesAt(ids, routes, now, direction),
      }))
    : ids.map((id) => ({ id, lines: linesAt([id], routes, now) }))
  if (ways.some(({ lines }) => lines === null)) return null
  return ways
    .flatMap(({ id, lines }) => {
      if (!lines?.length) return []
      // Ring trains go to Helsinki in both directions, so that does not tell them apart.
      const elsewhere = new Set(
        ways.flatMap((way) => (way.id === id ? [] : way.lines!.map((line) => line.destination))),
      )
      const own = lines.filter(({ destination }) => !elsewhere.has(destination))
      const telling = own.length > 0 ? own : lines
      const label = stop.mode === 'metro' ? METRO_LABELS[id] : labelFor(telling)
      return [{ id, label, lines, lng: averageLng(telling) }]
    })
    .sort((a, b) => a.lng - b.lng)
    .map(({ id, label, lines }) => ({ id, label, lines }))
}
