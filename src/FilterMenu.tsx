import { useRef } from 'react'
import { MODES } from './vehicles.ts'
import type { Mode } from './vehicles.ts'

type Props = {
  modes: Mode[]
  lines: string[]
  lineText: string
  connected: boolean
  count: number
  onToggle: (mode: Mode) => void
  onLineText: (text: string) => void
}

/** The menu button, pills for what is chosen, and the dialog in which to choose it. */
export default function FilterMenu(props: Props) {
  const { modes, lines, lineText, connected, count, onToggle, onLineText } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const open = () => dialog.current?.showModal()
  const close = () => dialog.current?.close()

  return (
    <>
      <button type="button" className="round" aria-label="Choose vehicles" onClick={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <button type="button" className="pills" aria-label="Change the selection" onClick={open}>
        {!connected && <span className="pill">Connecting to HSL…</span>}
        {MODES.filter(({ id }) => modes.includes(id)).map(({ id, label, color }) => (
          <span key={id} className="pill" style={{ '--mode': color, color: '#ffffff' }}>
            {label}
          </span>
        ))}
        {lines.length > 0 && <span className="pill">Lines {lines.join(', ')}</span>}
      </button>

      {/* A tap beside the content lands on the dialog element itself. */}
      <dialog
        ref={dialog}
        aria-labelledby="filter-title"
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div className="filters">
          <h2 id="filter-title">Show on the map</h2>
          <div className="modes" role="group" aria-label="Vehicle types">
            {MODES.map(({ id, label, color }) => (
              <button
                key={id}
                type="button"
                aria-pressed={modes.includes(id)}
                style={{ '--mode': color }}
                onClick={() => onToggle(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Lines"
            placeholder="Lines, e.g. 7, 550"
            value={lineText}
            onChange={(event) => onLineText(event.target.value)}
            enterKeyHint="done"
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            autoComplete="off"
            autoCapitalize="characters"
          />
          <div className="filters-end">
            <span className="status">
              {connected
                ? `${count} ${count === 1 ? 'vehicle' : 'vehicles'} in view`
                : 'Connecting to HSL…'}
            </span>
            <button type="button" onClick={close}>
              Done
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
