import { METRO_LABELS } from './departures.ts'
import type { Stop, TripAhead } from './route.ts'
import type { UserLocation } from './userLocation.ts'
import { describeDelay, MODES } from './vehicles.ts'
import type { LinePick, Vehicle } from './vehicles.ts'
import { describeWalk } from './walk.ts'

type Props = {
  vehicle: Vehicle
  trip: TripAhead | 'failed' | null
  location: UserLocation
  /** The lines in the filter, in both directions or in one. */
  lines: string[]
  picks: LinePick[]
  onTogglePick: (pick: LinePick) => void
  pickedStopId: string | null
  onPickStop: (id: string | null) => void
  onFindUser: () => void
  onClose: () => void
}

type StopsProps = Omit<Props, 'lines' | 'picks' | 'onTogglePick' | 'onClose'>

function Walk({ stop, location, onFindUser }: { stop: Stop } & StopsProps) {
  if (location.place) return <p className="walk">{describeWalk(location.place, stop)}</p>
  if (location.state === 'searching') return <p className="walk">Finding you…</p>
  return (
    <button type="button" className="walk" onClick={onFindUser}>
      Use my location for the walking time
    </button>
  )
}

function Stops(props: StopsProps) {
  const { vehicle, trip, pickedStopId, onPickStop } = props
  if (!trip) return null
  if (trip === 'failed') return <p className="next">Stops could not be loaded</p>

  const { stops } = trip
  if (stops.length === 0) return null
  const [next] = stops
  return (
    <details>
      <summary className="next">
        <span>
          Next stop: <b>{next.name}</b>
        </span>
        {next.time && <time>{next.time}</time>}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="stops">
        <ol aria-label="Upcoming stops">
          {stops.map((stop, index) => {
            const picked = stop.id === pickedStopId
            return (
              <li key={`${stop.id} ${stops.length - index}`} className={picked ? 'picked' : ''}>
                <button
                  type="button"
                  className="stop"
                  aria-expanded={picked}
                  onClick={() => onPickStop(picked ? null : stop.id)}
                >
                  <span>{stop.name}</span>
                  {stop.time && <time>{stop.time}</time>}
                </button>
                {picked && <Walk stop={stop} {...props} />}
              </li>
            )
          })}
        </ol>
        {next.time && (
          <p className="note">
            {vehicle.delay === null
              ? 'Times are from the timetable. This vehicle does not report delays.'
              : 'Times are estimates: the timetable plus the current delay.'}
          </p>
        )}
      </div>
    </details>
  )
}

/** The vehicle's line in its direction, as a stop's list would pick it. */
function pickFor(vehicle: Vehicle, trip: Props['trip']): LinePick {
  const { mode, direction, route } = vehicle
  const pick = {
    line: vehicle.line.toUpperCase(),
    direction,
    towards: mode === 'metro' ? METRO_LABELS[direction] : vehicle.destination,
  }
  // Without a path, the trip is not in the timetable. The map then looks for the line's route.
  if (!trip || trip === 'failed' || trip.path.length === 0) return pick
  const destination = trip.stops[trip.stops.length - 1].name
  return { ...pick, outline: { mode, destination, routes: [route] } }
}

export default function VehicleCard(allProps: Props) {
  const { lines, picks, onTogglePick, onClose, ...props } = allProps
  const { vehicle, trip } = props
  const pick = pickFor(vehicle, trip)
  const chosen =
    lines.includes(pick.line) ||
    picks.some(({ line, direction }) => line === pick.line && direction === pick.direction)
  const { label, color } = MODES.find(({ id }) => id === vehicle.mode)!
  const details = [
    label,
    vehicle.delay !== null && describeDelay(vehicle.delay),
    vehicle.speed !== null && `${Math.round(vehicle.speed * 3.6)} km/h`,
  ].filter(Boolean)

  return (
    <section className="card" aria-label="Selected vehicle" style={{ '--mode': color }}>
      <div className="card-head">
        {vehicle.line && (
          <button
            type="button"
            className="line-toggle"
            aria-label={`Show only line ${vehicle.line}`}
            aria-pressed={chosen}
            onClick={() => onTogglePick(pick)}
          >
            <strong>{vehicle.line}</strong>
          </button>
        )}
        <div>
          {vehicle.destination && <p className="destination">{vehicle.destination}</p>}
          <p className="details">{details.join(' · ')}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <Stops key={vehicle.id} {...props} />
    </section>
  )
}
