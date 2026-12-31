import { useCallback, useMemo, useRef, useState } from 'react'
import FilterMenu from './FilterMenu.tsx'
import LiveMap from './LiveMap.tsx'
import type { MapHandle, MapStatus } from './LiveMap.tsx'
import {
  loadLineText,
  loadModes,
  loadPicks,
  saveLineText,
  saveModes,
  savePicks,
} from './preferences.ts'
import type { MapStop } from './stops.ts'
import StopCard from './StopCard.tsx'
import type { UserLocation } from './userLocation.ts'
import { useOutlines } from './useOutlines.ts'
import { useTripAhead } from './useTripAhead.ts'
import VehicleCard from './VehicleCard.tsx'
import { MODES, parseLines } from './vehicles.ts'
import type { LinePick, Mode } from './vehicles.ts'

const ALL_MODES: Mode[] = MODES.map(({ id }) => id)
const NO_MODES: Mode[] = []

export default function App() {
  const [location, setLocation] = useState<UserLocation>({ state: 'unknown', place: null })
  const map = useRef<MapHandle>(null)
  const [lineText, setLineText] = useState(loadLineText)
  const [picks, setPicks] = useState(loadPicks)
  // Null until the user has chosen types, now or on an earlier visit. Choosing none
  // counts on a later visit only when there are lines to show instead.
  const [chosenModes, setChosenModes] = useState(() => {
    const saved = loadModes()
    return saved?.length || lineText.trim() || picks.length > 0 ? saved : null
  })
  const [status, setStatus] = useState<MapStatus>({
    connected: false,
    count: 0,
    selected: null,
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pickedStopId, setPickedStopId] = useState<string | null>(null)
  const [selectedStop, setSelectedStop] = useState<MapStop | null>(null)
  const [stopPlace, setStopPlace] = useState<{ lat: number; lng: number } | null>(null)
  const [problem, setProblem] = useState('')
  const trip = useTripAhead(status.selected)
  const lines = useMemo(() => parseLines(lineText), [lineText])
  const outlines = useOutlines(lines, picks)
  // Without a location or a choice, loading every vehicle would only waste data.
  const hasLines = lines.length > 0 || picks.length > 0
  const hasChoice = location.state === 'here' || hasLines
  const modes = chosenModes ?? (hasChoice ? ALL_MODES : NO_MODES)
  const showsNothing = modes.length === 0 && !hasLines

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    setPickedStopId(null)
  }, [])

  const selectStop = useCallback((stop: MapStop | null) => {
    setSelectedStop(stop)
    setStopPlace(null)
  }, [])
  const markedStop = useMemo(
    () => selectedStop && { ...selectedStop, ...stopPlace },
    [selectedStop, stopPlace],
  )

  function changeLines(text: string) {
    setLineText(text)
    saveLineText(text)
  }

  function changePicks(next: LinePick[]) {
    setPicks(next)
    savePicks(next)
  }

  /** Adds a line in one direction, or takes it out again, also when it was typed. */
  function togglePick(pick: LinePick) {
    const others = picks.filter(
      ({ line, direction }) => line !== pick.line || direction !== pick.direction,
    )
    const isTyped = lines.includes(pick.line)
    if (isTyped) changeLines(lines.filter((line) => line !== pick.line).join(', '))
    changePicks(isTyped || others.length < picks.length ? others : [...picks, pick])
  }

  function toggle(mode: Mode) {
    const next = modes.includes(mode) ? modes.filter((id) => id !== mode) : [...modes, mode]
    setChosenModes(next)
    saveModes(next)
  }

  return (
    <main>
      <h1 className="visually-hidden">Live HSL vehicle map</h1>
      <LiveMap
        ref={map}
        modes={modes}
        lines={lines}
        picks={picks}
        outlines={outlines}
        selectedId={selectedId}
        trip={trip === 'failed' ? null : trip}
        pickedStopId={pickedStopId}
        selectedStop={markedStop}
        onSelect={select}
        onSelectStop={selectStop}
        onStatus={setStatus}
        onLocation={setLocation}
        onProblem={setProblem}
      />
      {showsNothing && location.state === 'none' && (
        <button type="button" className="hint" onClick={() => map.current?.nearMe()}>
          Choose vehicle types from the menu, or <b>tap here to see what is near you</b>
        </button>
      )}
      {showsNothing && (location.state === 'elsewhere' || location.state === 'here') && (
        <p className="hint">Choose vehicle types from the menu</p>
      )}
      {status.selected && (
        <VehicleCard
          vehicle={status.selected}
          trip={trip}
          location={location}
          lines={lines}
          picks={picks}
          onTogglePick={togglePick}
          pickedStopId={pickedStopId}
          onPickStop={setPickedStopId}
          onFindUser={() => map.current?.findUser()}
          onClose={() => select(null)}
        />
      )}
      {selectedStop && (
        <StopCard
          key={selectedStop.id}
          stop={selectedStop}
          location={location}
          lines={lines}
          picks={picks}
          onTogglePick={togglePick}
          onPlace={setStopPlace}
          onClose={() => selectStop(null)}
        />
      )}
      <div className="bottom">
        {problem && (
          <p role="alert" className="problem">
            {problem}
          </p>
        )}
        <div className="controls">
          <FilterMenu
            modes={modes}
            lines={lines}
            picks={picks}
            lineText={lineText}
            connected={status.connected}
            count={status.count}
            onToggle={toggle}
            onLineText={changeLines}
            onRemovePicks={(line) => changePicks(picks.filter((pick) => pick.line !== line))}
          />
          <button
            type="button"
            className="round near-me"
            aria-label={location.state === 'searching' ? undefined : 'Near me'}
            onClick={() => map.current?.nearMe()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 4 4 11l7 2 2 7z" />
            </svg>
            {location.state === 'searching' && 'Finding you…'}
          </button>
        </div>
      </div>
    </main>
  )
}
