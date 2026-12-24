import { useEffect, useState } from 'react'
import { loadRoute, upcomingStops } from './stops.ts'
import type { RouteStops } from './stops.ts'
import { describeDelay, MODES } from './vehicles.ts'
import type { Vehicle } from './vehicles.ts'

type Props = { vehicle: Vehicle; onClose: () => void }

function Stops({ vehicle }: { vehicle: Vehicle }) {
  const { route } = vehicle
  const [result, setResult] = useState<{ route: string; stops: RouteStops | null } | null>(null)

  useEffect(() => {
    let current = true
    loadRoute(route).then(
      (stops) => current && setResult({ route, stops }),
      () => current && setResult({ route, stops: null }),
    )
    return () => {
      current = false
    }
  }, [route])

  if (result?.route !== route) return null
  if (!result.stops) return <p className="next">Stops could not be loaded</p>

  const [next, ...later] = upcomingStops(result.stops, vehicle)
  if (!next) return null
  const nextStop = (
    <span>
      Next stop: <b>{next.name}</b>
    </span>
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
        {later.map(({ id, name }, index) => (
          <li key={`${id} ${later.length - index}`}>{name}</li>
        ))}
      </ol>
    </details>
  )
}

export default function VehicleCard({ vehicle, onClose }: Props) {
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
      <Stops key={vehicle.id} vehicle={vehicle} />
    </section>
  )
}
