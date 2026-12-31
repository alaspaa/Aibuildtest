import { useEffect, useMemo, useState } from 'react'
import { HOURS_AHEAD, METRO_LABELS, scheduleAt, waysFrom } from './departures.ts'
import type { StopLine } from './departures.ts'
import LineSchedule from './LineSchedule.tsx'
import { loadRoute } from './route.ts'
import type { RouteData } from './route.ts'
import { isRail } from './stops.ts'
import type { MapStop } from './stops.ts'
import type { UserLocation } from './userLocation.ts'
import { MODES } from './vehicles.ts'
import type { LinePick } from './vehicles.ts'
import { describeWalk } from './walk.ts'

type Props = {
  stop: MapStop
  location: UserLocation
  /** The lines in the filter, in both directions or in one. */
  lines: string[]
  picks: LinePick[]
  onTogglePick: (pick: LinePick) => void
  /** Where to wait for the chosen direction. */
  onPlace: (place: { lat: number; lng: number }) => void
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
export default function StopCard(props: Props) {
  const { stop, location, lines, picks, onTogglePick, onPlace, onClose } = props
  const [routes, setRoutes] = useState<RouteData[] | 'failed' | null>(null)
  const [wayId, setWayId] = useState<string | null>(null)
  const [scheduled, setScheduled] = useState<StopLine | null>(null)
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
  const ways = useMemo(
    () => (Array.isArray(routes) ? waysFrom(stop, routes, now) : []),
    [stop, routes, now],
  )
  // Kept from the start, so that the card stays on it if the order changes with the timetable.
  if (wayId === null && ways?.length) setWayId(ways[0].id)
  const way = ways?.find(({ id }) => id === wayId) ?? ways?.[0]
  // On a street, the direction decides which side to wait on.
  const { lat, lng } = stop.parts.find(({ id }) => id === way?.id) ?? stop
  useEffect(() => onPlace({ lat, lng }), [onPlace, lat, lng])
  const schedule = useMemo(() => {
    if (!scheduled || !way || !Array.isArray(routes)) return null
    const ids = isRail(stop.mode) ? stop.parts.map(({ id }) => id) : [way.id]
    return scheduleAt(ids, routes, now, scheduled)
  }, [scheduled, way, routes, stop, now])
  const { label, color } = MODES.find(({ id }) => id === stop.mode)!

  return (
    <section className="card stop-card" aria-label="Selected stop" style={{ '--mode': color }}>
      <div className="card-head">
        {scheduled && schedule ? (
          <>
            <strong>{scheduled.line}</strong>
            <div>
              <p className="destination">{scheduled.destination}</p>
            </div>
          </>
        ) : (
          <div>
            <p className="destination">{stop.name}</p>
            <p className="details">{label} {isRail(stop.mode) ? 'station' : 'stop'}</p>
            {location.place && (
              <p className="details">{describeWalk(location.place, { lat, lng })}</p>
            )}
          </div>
        )}
        <button type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {routes === null && <p className="next">Loading lines…</p>}
      {routes === 'failed' && <p className="next">Lines could not be loaded</p>}
      {ways === null && <p className="next">The timetable is out of date</p>}
      {Array.isArray(routes) && ways?.length === 0 && (
        <p className="next">Nothing leaves from this stop in the next {HOURS_AHEAD} hours</p>
      )}
      {schedule && (
        <>
          <LineSchedule schedule={schedule} stopName={stop.name} />
          <button type="button" className="back" onClick={() => setScheduled(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12H4M10 6l-6 6 6 6" />
            </svg>
            All lines
          </button>
        </>
      )}
      {way && !schedule && (
        <div className="lines">
          <ul aria-label="Lines from this stop">
            {way.lines.map((stopLine) => {
              const { line: name, direction, destination, times } = stopLine
              const line = name.toUpperCase()
              const chosen =
                lines.includes(line) ||
                picks.some((pick) => pick.line === line && pick.direction === direction)
              const towards = stop.mode === 'metro' ? METRO_LABELS[direction] : destination
              return (
                <li key={`${line} ${direction} ${destination}`}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => {
                      const ids = stop.routes.filter(
                        (_, index) => Array.isArray(routes) && routes[index].line === name,
                      )
                      const outline = { mode: stop.mode, destination, routes: ids }
                      onTogglePick({ line, direction, towards, outline })
                    }}
                  >
                    <strong>{name}</strong>
                    <span>
                      {destination}
                      <small>{times.join('  ')}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="show-schedule"
                    aria-label={`Schedule of ${name} to ${destination}`}
                    onClick={() => setScheduled(stopLine)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {ways && ways.length > 1 && !schedule && (
        <div className="ways" role="group" aria-label="Direction">
          {ways.map(({ id, label: towards }, index) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === way?.id}
              onClick={() => setWayId(id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={index === 0 ? 'M20 12H4M10 6l-6 6 6 6' : 'M4 12h16M14 6l6 6-6 6'} />
              </svg>
              <span>{towards}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
