type Place = { lat: number; lng: number }

/** Streets are rarely straight: walks in cities are typically about this much longer. */
const DETOUR = 1.3
/** 4.8 km/h, an ordinary walking pace. */
const METRES_PER_MINUTE = 80
const MAX_MINUTES = 120

/** In a straight line. */
export function metresBetween(a: Place, b: Place): number {
  const metresPerDegree = 111_320
  const narrowing = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180)
  return metresPerDegree * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * narrowing)
}

/** An estimate from the distance alone, as the app does not know the streets. */
export function describeWalk(from: Place, to: Place): string {
  const metres = metresBetween(from, to) * DETOUR
  const minutes = Math.max(1, Math.ceil(metres / METRES_PER_MINUTE))
  const distance =
    metres < 950
      ? `${Math.max(50, Math.round(metres / 50) * 50)} m`
      : `${(metres / 1000).toFixed(metres < 9950 ? 1 : 0)} km`
  return minutes > MAX_MINUTES
    ? `Too far to walk, about ${distance}`
    : `About ${minutes} min walk, ${distance}`
}
