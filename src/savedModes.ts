import { MODES } from './vehicles.ts'
import type { Mode } from './vehicles.ts'

const STORAGE_KEY = 'vehicle-types'

/** The vehicle types chosen last time, or null when there was no choice. */
export function loadModes(): Mode[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(saved)) return null
    const modes = MODES.map(({ id }) => id).filter((id) => saved.includes(id))
    return modes.length > 0 ? modes : null
  } catch {
    return null
  }
}

export function saveModes(modes: Mode[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(modes))
  } catch {
    // The types then have to be chosen again next time.
  }
}
