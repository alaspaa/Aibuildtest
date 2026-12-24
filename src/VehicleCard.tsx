import type { TripAhead } from './route.ts'
import { describeDelay, MODES } from './vehicles.ts'
import type { Vehicle } from './vehicles.ts'

type Props = { vehicle: Vehicle; trip: TripAhead | 'failed' | null; onClose: () => void }

function Stops({ vehicle, trip }: Omit<Props, 'onClose'>) {
  if (!trip) return null
  if (trip === 'failed') return <p className="next">Stops could not be loaded</p>

  const [next, ...later] = trip.stops
  if (!next) return null
  const nextStop = (
    <>
      <span>
        Next stop: <b>{next.name}</b>
      </span>
      {next.time && <time>{next.time}</time>}
    </>
  )
  if (later.length === 0) return <p className="next">{nextStop}</p>
  return (
    <details>
      <summary className="next">
        {nextStop}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <ol aria-label="Later stops">
        {later.map(({ id, name, time }, index) => (
          <li key={`${id} ${later.length - index}`}>
            <span>{name}</span>
            {time && <time>{time}</time>}
          </li>
        ))}
      </ol>
      {next.time && (
        <p className="note">
          {vehicle.delay === null
            ? 'Times are from the timetable. This vehicle does not report delays.'
            : 'Times are estimates: the timetable plus the current delay.'}
        </p>
      )}
    </details>
  )
}

export default function VehicleCard({ vehicle, trip, onClose }: Props) {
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
      <Stops key={vehicle.id} vehicle={vehicle} trip={trip} />
    </section>
  )
}
