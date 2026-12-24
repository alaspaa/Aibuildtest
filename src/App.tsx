import { useState } from 'react'
import type { FormEvent } from 'react'
import { loadEntries, saveEntries } from './entries.ts'
import type { Entry } from './entries.ts'

const timeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

export default function App() {
  const [entries, setEntries] = useState(loadEntries)
  const [draft, setDraft] = useState('')
  const [deleted, setDeleted] = useState<Entry | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)

  function update(next: Entry[]) {
    setEntries(next)
    setSaveFailed(!saveEntries(next))
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) return
    update([{ id: crypto.randomUUID(), text, createdAt: Date.now() }, ...entries])
    setDraft('')
    setDeleted(null)
  }

  function remove(entry: Entry) {
    update(entries.filter(({ id }) => id !== entry.id))
    setDeleted(entry)
  }

  function undo() {
    if (!deleted) return
    update([...entries, deleted].sort((a, b) => b.createdAt - a.createdAt))
    setDeleted(null)
  }

  return (
    <div className="app">
      <header>
        <h1>Tracker</h1>
      </header>

      <main>
        {entries.length === 0 ? (
          <p className="empty">Nothing here yet. Add your first entry below.</p>
        ) : (
          <ul>
            {entries.map((entry) => (
              <li key={entry.id}>
                <div className="entry">
                  <span>{entry.text}</span>
                  <time dateTime={new Date(entry.createdAt).toISOString()}>
                    {timeFormat.format(entry.createdAt)}
                  </time>
                </div>
                <button
                  type="button"
                  className="delete"
                  aria-label={`Delete ${entry.text}`}
                  onClick={() => remove(entry)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer>
        {saveFailed && (
          <p className="notice" role="alert">
            Your browser could not save this. Changes will be lost when you close the page.
          </p>
        )}
        {deleted && (
          <div className="notice" role="status">
            <span>Entry deleted</span>
            <button type="button" onClick={undo}>
              Undo
            </button>
          </div>
        )}
        <form onSubmit={add}>
          <input
            aria-label="New entry"
            placeholder="New entry"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            enterKeyHint="done"
            autoComplete="off"
          />
          <button type="submit" disabled={!draft.trim()}>
            Add
          </button>
        </form>
      </footer>
    </div>
  )
}
