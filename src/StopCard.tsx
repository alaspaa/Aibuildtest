import { useEffect, useMemo, useState } from 'react'
import { HOURS_AHEAD, linesAt } from './departures.ts'
import { loadRoute } from './route.ts'
import type { MapStop, RouteData } from './route.ts'
import type { UserLocation } from './userLocation.ts'
import { MODES } from './vehicles.ts'
import { describeWalk } from './walk.ts'

type Props = {
  stop: MapStop
  location: UserLocation
  /** The lines in the filter. */
  chosenLines: string[]
  onToggleLine: (line: string) => void
  onClose: () => void
}

const CLOCK_MS = 15_000

function useClock(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Shows one stop. Give it the stop's id as its key, so that each stop starts afresh. */
export default function StopCard({ stop, location, chosenLines, onToggleLine, onClose }: Props) {
  const [routes, setRoutes] = useState<RouteData[] | 'failed' | null>(null)
  const now = useClock()
  useEffect(() => {
    let current = true
    Promise.all(stop.routes.map(loadRoute)).then(
      (loaded) => current && setRoutes(loaded),
      () => current && setRoutes('failed'),
    )
    return () => {
      current = false
    }
  }, [stop])
  const lines = useMemo(
    () => (Array.isArray(routes) ? linesAt(stop.id, routes, now) : []),
    [stop, routes, now],
  )
  const { label, color } = MODES.find(({ id }) => id === stop.mode)!

  return (
    <section className="card" aria-label="Selected stop" style={{ '--mode': color }}>
      <div className="card-head">
        <div>
          <p className="destination">{stop.name}</p>
          <p className="details">
            {label} stop
            {location.place && ` · ${describeWalk(location.place, stop)}`}
          </p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {routes === null && <p className="next">Loading lines…</p>}
      {routes === 'failed' && <p className="next">Lines could not be loaded</p>}
      {lines === null && <p className="next">The timetable is out of date</p>}
      {Array.isArray(routes) && lines?.length === 0 && (
        <p className="next">Nothing leaves from this stop in the next {HOURS_AHEAD} hours</p>
      )}
      {lines && lines.length > 0 && (
        <div className="lines">
          <p className="note">Tap a line to see its vehicles. Times are from the timetable.</p>
          <ul aria-label="Lines from this stop">
            {lines.map(({ line, destination, times }) => {
              const chosen = chosenLines.includes(line.toUpperCase())
              return (
                <li key={`${line} ${destination}`}>
                  <button type="button" aria-pressed={chosen} onClick={() => onToggleLine(line)}>
                    <strong>{line}</strong>
                    <span>
                      {destination}
                      <small>{times.join('  ')}</small>
                    </span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={chosen ? 'M5 12l5 5 9-10' : 'M12 5v14M5 12h14'} />
                    </svg>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
