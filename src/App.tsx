import { useMemo, useState } from 'react'
import LiveMap from './LiveMap.tsx'
import type { MapStatus } from './LiveMap.tsx'
import { useTripAhead } from './useTripAhead.ts'
import VehicleCard from './VehicleCard.tsx'
import { MODES, parseLines } from './vehicles.ts'
import type { Mode } from './vehicles.ts'

const ALL_MODES = MODES.map(({ id }) => id)

export default function App() {
  const [modes, setModes] = useState<Mode[]>(ALL_MODES)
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

  function toggle(mode: Mode) {
    setModes(modes.includes(mode) ? modes.filter((id) => id !== mode) : [...modes, mode])
  }

  const statusText = status.connected
    ? `${status.count} ${status.count === 1 ? 'vehicle' : 'vehicles'} in view`
    : 'Connecting to HSL…'

  return (
    <div className="app">
      <main>
        <h1 className="visually-hidden">Live HSL vehicle map</h1>
        <LiveMap
          modes={modes}
          lines={lines}
          selectedId={selectedId}
          trip={trip === 'failed' ? null : trip}
          onSelect={setSelectedId}
          onStatus={setStatus}
          onProblem={setProblem}
        />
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
