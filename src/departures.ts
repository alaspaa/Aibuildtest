import type { RouteData } from './route.ts'

/** A line that leaves from a stop towards one destination. */
export type StopLine = {
  line: string
  destination: string
  /** The next departures, such as "09:22". Empty when there are none in the coming day. */
  times: string[]
}

const MAX_TIMES = 3
const DAY_MINUTES = 24 * 60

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

/** The lines that leave from a stop, the soonest first. */
export function linesAt(stopId: string, routes: RouteData[], now: number): StopLine[] {
  const [today, time] = helsinkiTime.format(now).split(' ')
  const found = new Map<string, { line: string; destination: string; departures: Set<number> }>()

  for (const { line, stops, dates, patterns } of routes) {
    if (!line) continue
    // Minutes are counted from the start of the first date.
    const day = dates.indexOf(today)
    const from = day * DAY_MINUTES + toMinutes(time)
    for (const pattern of patterns) {
      const destination = stops[pattern.stops[pattern.stops.length - 1]][0]
      pattern.stops.forEach((id, index) => {
        // Nothing leaves from the last stop.
        if (id !== stopId || index === pattern.stops.length - 1) return
        const key = `${line}|${destination}`
        if (!found.has(key)) found.set(key, { line, destination, departures: new Set() })
        if (day === -1) return
        const { departures } = found.get(key)!
        for (const [start, trips] of Object.entries(pattern.trips)) {
          for (const [days, minutes, pastMidnight = 0] of trips) {
            const sinceMidnight =
              toMinutes(start) + pastMidnight * DAY_MINUTES + pattern.minutes[minutes][index]
            for (let i = 0; i < dates.length; i++) {
              const departure = i * DAY_MINUTES + sinceMidnight
              if (days & (1 << i) && departure >= from && departure < from + DAY_MINUTES) {
                departures.add(departure)
              }
            }
          }
        }
      })
    }
  }

  const all = [...found.values()].map(({ line, destination, departures }) => ({
    line,
    destination,
    next: [...departures].sort((a, b) => a - b).slice(0, MAX_TIMES),
  }))
  const running = new Set(all.filter(({ next }) => next.length > 0).map(({ line }) => line))
  return (
    all
      // A line's rare destinations only matter while it goes there.
      .filter(({ line, next }) => next.length > 0 || !running.has(line))
      .sort(
        (a, b) =>
          (a.next[0] ?? Infinity) - (b.next[0] ?? Infinity) ||
          a.line.localeCompare(b.line, 'fi', { numeric: true }),
      )
      .map(({ line, destination, next }) => ({ line, destination, times: next.map(toTime) }))
  )
}
