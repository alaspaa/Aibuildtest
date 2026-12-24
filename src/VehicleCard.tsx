import { describeDelay, MODES } from './vehicles.ts'
import type { Vehicle } from './vehicles.ts'

type Props = { vehicle: Vehicle; onClose: () => void }

export default function VehicleCard({ vehicle, onClose }: Props) {
  const { label, color } = MODES.find(({ id }) => id === vehicle.mode)!
  const details = [
    label,
    vehicle.delay !== null && describeDelay(vehicle.delay),
    vehicle.speed !== null && `${Math.round(vehicle.speed * 3.6)} km/h`,
  ].filter(Boolean)

  return (
    <section className="card" aria-label="Selected vehicle">
      <strong style={{ '--mode': color }}>{vehicle.line}</strong>
      <div>
        {vehicle.destination && <p className="destination">{vehicle.destination}</p>}
        <p className="details">{details.join(' · ')}</p>
      </div>
      <button type="button" aria-label="Close" onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </section>
  )
}
