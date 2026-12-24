export type Entry = {
  id: string
  text: string
  createdAt: number
}

const STORAGE_KEY = 'tracker.entries'

function isEntry(value: unknown): value is Entry {
  const entry = value as Entry | null
  return (
    typeof entry?.id === 'string' &&
    typeof entry.text === 'string' &&
    typeof entry.createdAt === 'number'
  )
}

export function loadEntries(): Entry[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isEntry) : []
  } catch {
    return []
  }
}

/** Returns false when the browser refuses to store data, such as when storage is full. */
export function saveEntries(entries: Entry[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    return true
  } catch {
    return false
  }
}
