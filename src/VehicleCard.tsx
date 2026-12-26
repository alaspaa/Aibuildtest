import type { Stop, TripAhead } from './route.ts'
import type { UserLocation } from './userLocation.ts'
import { describeDelay, MODES } from './vehicles.ts'
import type { Vehicle } from './vehicles.ts'
import { describeWalk } from './walk.ts'

type Props = {
  vehicle: Vehicle
  trip: TripAhead | 'failed' | null
  location: UserLocation
  pickedStopId: string | null
  onPickStop: (id: string | null) => void
  onFindUser: () => void
  onClose: () => void
}

type StopsProps = Omit<Props, 'onClose'>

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
        <p className="note">Tap a stop for the walking time.</p>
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

export default function VehicleCard({ onClose, ...props }: Props) {
  const { vehicle } = props
  const { label, color } = MODES.find(({ id }) => id === vehicle.mode)!
  const details = [
    label,
    vehicle.delay !== null && describeDelay(vehicle.delay),
    vehicle.speed !== null && `${Math.round(vehicle.speed * 3.6)} km/h`,
  ].filter(Boolean)

  return (
    <section className="card" aria-label="Selected vehicle" style={{ '--mode': color }}>
      <div className="card-head">
        <strong>{vehicle.line}</strong>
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
