import { isInside } from './vehicles.ts'
import type { Bounds } from './vehicles.ts'

export type View = { lat: number; lng: number; zoom: number }

const STORAGE_KEY = 'map-view'
const HELSINKI: View = { lat: 60.1712, lng: 24.9414, zoom: 13 }
/** Where HSL's vehicles run. The map does not open anywhere else, as it would be empty. */
const HSL_AREA: Bounds = { west: 23.9, south: 59.9, east: 25.7, north: 61 }

export function isInHslArea(place: { lat: number; lng: number }) {
  return isInside(place, HSL_AREA)
}

/** The view the map had when it was last used, or central Helsinki. */
export function loadView(): View {
  try {
    const { lat, lng, zoom } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? {}
    if (isInHslArea({ lat, lng }) && Number.isFinite(zoom)) return { lat, lng, zoom }
  } catch {
    // Damaged, or the browser blocks storage.
  }
  return HELSINKI
}

export function saveView(view: View) {
  if (!isInHslArea(view)) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(view))
  } catch {
    // The map then opens in central Helsinki next time.
  }
}

/**
 * The user's place, but only when the browser already allows it, so that opening
 * the app never asks. The browser keeps that choice, so the app does not save it.
 */
export async function placeIfAllowed(): Promise<{ lat: number; lng: number } | null> {
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' })
    if (state !== 'granted') return null
    const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        maximumAge: 60_000,
        timeout: 10_000,
      }),
    )
    return { lat: coords.latitude, lng: coords.longitude }
  } catch {
    return null
  }
}
