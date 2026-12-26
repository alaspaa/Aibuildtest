import { useRef } from 'react'
import { MODES, separateLines } from './vehicles.ts'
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

type PillProps = { label: string; color?: string; onRemove: () => void }

/** The whole pill removes the choice, because the cross alone is too small for a finger. */
function Pill({ label, color, onRemove }: PillProps) {
  return (
    <button
      type="button"
      className="pill"
      aria-label={`Remove ${label}`}
      style={color ? { '--mode': color, color: '#ffffff' } : undefined}
      onClick={onRemove}
    >
      {label}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  )
}

/** The menu button, pills for what is chosen, and the dialog in which to choose it. */
export default function FilterMenu(props: Props) {
  const { modes, lines, lineText, connected, count, onToggle, onLineText } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const open = () => dialog.current?.showModal()
  const close = () => dialog.current?.close()

  return (
    <>
      <button type="button" className="round menu-button" aria-label="Choose vehicles" onClick={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <div className="pills" role="group" aria-label="Shown on the map">
        {!connected && <span className="pill">Connecting to HSL…</span>}
        {MODES.filter(({ id }) => modes.includes(id)).map(({ id, label, color }) => (
          <Pill key={id} label={label} color={color} onRemove={() => onToggle(id)} />
        ))}
        {lines.map((line) => (
          <Pill
            key={line}
            label={line}
            onRemove={() => onLineText(lines.filter((other) => other !== line).join(', '))}
          />
        ))}
      </div>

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
            placeholder="Lines, e.g. 7 550"
            value={lineText}
            onChange={({ target }) => {
              // Changing the text moves the cursor to the end, so only do it there.
              const atEnd = target.selectionStart === target.value.length
              onLineText(atEnd ? separateLines(target.value) : target.value)
            }}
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
