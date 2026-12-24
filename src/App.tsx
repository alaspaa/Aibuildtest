import { useMemo, useRef, useState } from 'react'
import LiveMap from './LiveMap.tsx'
import type { MapHandle, MapStatus } from './LiveMap.tsx'
import { loadModes, saveModes } from './savedModes.ts'
import type { LocationState } from './userLocation.ts'
import { useTripAhead } from './useTripAhead.ts'
import VehicleCard from './VehicleCard.tsx'
import { MODES, parseLines } from './vehicles.ts'
import type { Mode } from './vehicles.ts'

const ALL_MODES: Mode[] = MODES.map(({ id }) => id)
const NO_MODES: Mode[] = []

export default function App() {
  // Null until the user has chosen types, now or on an earlier visit.
  const [chosenModes, setChosenModes] = useState(loadModes)
  const [location, setLocation] = useState<LocationState>('unknown')
  const map = useRef<MapHandle>(null)
  const [lineText, setLineText] = useState('')
  const [status, setStatus] = useState<MapStatus>({
    connected: false,
    count: 0,
    selected: null,
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const trip = useTripAhead(status.selected)
  const lines = useMemo(() => parseLines(lineText), [lineText])
  // Without a location or a choice, loading every vehicle would only waste data.
  const modes = chosenModes ?? (location === 'here' || lines.length > 0 ? ALL_MODES : NO_MODES)

  function toggle(mode: Mode) {
    const next = modes.includes(mode) ? modes.filter((id) => id !== mode) : [...modes, mode]
    setChosenModes(next)
    saveModes(next)
  }

  const statusText = status.connected
    ? `${status.count} ${status.count === 1 ? 'vehicle' : 'vehicles'} in view`
    : 'Connecting to HSL…'

  return (
    <div className="app">
      <main>
        <h1 className="visually-hidden">Live HSL vehicle map</h1>
        <LiveMap
          ref={map}
          modes={modes}
          lines={lines}
          selectedId={selectedId}
          trip={trip === 'failed' ? null : trip}
          onSelect={setSelectedId}
          onStatus={setStatus}
          onLocation={setLocation}
          onProblem={setProblem}
        />
        {modes.length === 0 && location === 'none' && (
          <button type="button" className="hint" onClick={() => map.current?.nearMe()}>
            Choose a vehicle type below, or <b>tap here to see what is near you</b>
          </button>
        )}
        {modes.length === 0 && location === 'elsewhere' && (
          <p className="hint">Choose a vehicle type below</p>
        )}
        <button type="button" className="near-me" onClick={() => map.current?.nearMe()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 4 4 11l7 2 2 7z" />
          </svg>
          {location === 'searching' ? 'Finding you…' : 'Near me'}
        </button>
        {status.selected && (
          <VehicleCard
            vehicle={status.selected}
            trip={trip}
            onClose={() => setSelectedId(null)}
          />
        )}
      </main>

      <footer>
        {problem && <p role="alert">{problem}</p>}
        <div className="modes" role="group" aria-label="Vehicle types">
          {MODES.map(({ id, label, color }) => (
            <button
              key={id}
              type="button"
              aria-pressed={modes.includes(id)}
              style={{ '--mode': color }}
              onClick={() => toggle(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="lines">
          <input
            type="search"
            aria-label="Lines"
            placeholder="Lines, e.g. 7, 550"
            value={lineText}
            onChange={(event) => setLineText(event.target.value)}
            enterKeyHint="done"
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            autoComplete="off"
            autoCapitalize="characters"
          />
          <span className="status">{statusText}</span>
        </div>
      </footer>
    </div>
  )
}
