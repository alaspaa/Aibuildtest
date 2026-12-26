import type { RouteData } from './route.ts'

/** A line that leaves from a stop towards one destination. */
export type StopLine = {
  line: string
  destination: string
  /** The next departures, such as "09:22". */
  times: string[]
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

/** The lines that leave from a stop soon, the soonest first. Null when the timetable is too old. */
export function linesAt(stopId: string, routes: RouteData[], now: number): StopLine[] | null {
  const [today, time] = helsinkiTime.format(now).split(' ')
  if (!routes.some(({ dates }) => dates.includes(today))) return null
  const found = new Map<string, { line: string; destination: string; departures: Set<number> }>()

  for (const { line, stops, dates, patterns } of routes) {
    if (!line || !dates.includes(today)) continue
    // Minutes are counted from the start of the first date.
    const from = dates.indexOf(today) * DAY_MINUTES + toMinutes(time)
    const until = from + HOURS_AHEAD * 60
    for (const pattern of patterns) {
      const destination = stops[pattern.stops[pattern.stops.length - 1]][0]
      pattern.stops.forEach((id, index) => {
        // Nothing leaves from the last stop.
        if (id !== stopId || index === pattern.stops.length - 1) return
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
      next: [...departures].sort((a, b) => a - b).slice(0, MAX_TIMES),
    }))
    .filter(({ next }) => next.length > 0)
    .sort((a, b) => a.next[0] - b.next[0] || a.line.localeCompare(b.line, 'fi', { numeric: true }))
    .map(({ line, destination, next }) => ({ line, destination, times: next.map(toTime) }))
}
