import type { Mode } from './vehicles.ts'
import { metresBetween } from './walk.ts'

type Place = { lat: number; lng: number }

/** One platform or roadside stop, with the ids of the routes that use it. */
export type SingleStop = Place & { id: string; name: string; mode: Mode; routes: string[] }

/** A dot on the map: a single stop, or several that would overlap. */
export type MapStop = SingleStop & {
  /** The stops it stands for. Its own place is in their middle. */
  parts: (Place & { id: string })[]
}

/** Stops of the same name further apart than this are different places. */
const SAME_PLACE_METRES = 300
/** About where two dots come apart at the zoom of "near me". */
const PAIR_METRES = 60

export const isRail = (mode: Mode) => mode === 'metro' || mode === 'train'

function combine(stops: SingleStop[]): MapStop {
  const middle = (key: 'lat' | 'lng') =>
    stops.reduce((sum, stop) => sum + stop[key], 0) / stops.length
  return {
    ...stops[0],
    lat: middle('lat'),
    lng: middle('lng'),
    routes: [...new Set(stops.flatMap(({ routes }) => routes))],
    parts: stops.map(({ id, lat, lng }) => ({ id, lat, lng })),
  }
}

/**
 * Combines the platforms of each station, and stops that face each other across a street.
 * The platforms of bus terminals stay apart, because there it matters which is which.
 */
export function groupStops(stops: SingleStop[]): MapStop[] {
  const named = new Map<string, SingleStop[]>()
  for (const stop of stops) {
    const key = `${stop.mode}|${stop.name}`
    named.set(key, [...(named.get(key) ?? []), stop])
  }
  return [...named.values()].flatMap((sameName) => {
    const groups: SingleStop[][] = []
    for (const stop of sameName) {
      const group = groups.find((others) =>
        others.some((other) => metresBetween(stop, other) <= SAME_PLACE_METRES),
      )
      if (group) group.push(stop)
      else groups.push([stop])
    }
    return groups.flatMap((group) => {
      const isPair = group.length === 2 && metresBetween(group[0], group[1]) <= PAIR_METRES
      return isRail(group[0].mode) || isPair
        ? [combine(group)]
        : group.map((stop) => combine([stop]))
    })
  })
}
