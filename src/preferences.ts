import { MODES } from './vehicles.ts'
import type { LinePick, Mode } from './vehicles.ts'

const MODES_KEY = 'vehicle-types'
const LINES_KEY = 'lines'
const PICKS_KEY = 'picked-lines'

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // It then has to be chosen again next time.
  }
}

/** The vehicle types chosen last time, or null when there was no choice. */
export function loadModes(): Mode[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MODES_KEY) ?? 'null')
    if (!Array.isArray(saved)) return null
    const modes = MODES.map(({ id }) => id).filter((id) => saved.includes(id))
    // An empty list is a choice too, to see only the chosen lines.
    return modes.length === saved.length ? modes : null
  } catch {
    return null
  }
}

export function saveModes(modes: Mode[]) {
  save(MODES_KEY, JSON.stringify(modes))
}

/** The lines as the user typed them last time. */
export function loadLineText(): string {
  try {
    return localStorage.getItem(LINES_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveLineText(text: string) {
  save(LINES_KEY, text)
}

/** The lines picked at stops last time, with their directions. */
export function loadPicks(): LinePick[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PICKS_KEY) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter(
      (pick) =>
        typeof pick?.line === 'string' &&
        typeof pick.direction === 'number' &&
        typeof pick.towards === 'string' &&
        (pick.outline === undefined || Array.isArray(pick.outline?.routes)),
    )
  } catch {
    return []
  }
}

export function savePicks(picks: LinePick[]) {
  save(PICKS_KEY, JSON.stringify(picks))
}
