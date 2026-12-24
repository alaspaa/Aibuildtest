import { Marker } from 'maplibre-gl'
import type { Map } from 'maplibre-gl'
import { isInHslArea } from './view.ts'

/** "here" is inside the HSL area, "elsewhere" is outside it. */
export type LocationState = 'unknown' | 'searching' | 'here' | 'elsewhere' | 'none'

const NEAR_ZOOM = 14

type Options = {
  onState: (state: LocationState) => void
  onProblem: (problem: string) => void
}

/** Shows the user on the map as a dot, and moves the map to them when asked. */
export function trackUser(map: Map, { onState, onProblem }: Options) {
  let watch: number | null = null
  let place: { lat: number; lng: number } | null = null
  let snapWhenFound = false
  const element = document.createElement('div')
  element.className = 'maplibregl-user-location-dot'
  const dot = new Marker({ element })

  function snap() {
    if (!place) return
    map.flyTo({ center: place, zoom: Math.max(map.getZoom(), NEAR_ZOOM) })
    onProblem(
      isInHslArea(place) ? '' : 'You are outside the HSL area, so there are no vehicles near you.',
    )
  }

  function stop() {
    if (watch !== null) navigator.geolocation.clearWatch(watch)
    watch = null
    place = null
    dot.remove()
  }

  function start() {
    if (watch !== null) return
    onState('searching')
    watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        place = { lat: coords.latitude, lng: coords.longitude }
        dot.setLngLat(place).addTo(map)
        onState(isInHslArea(place) ? 'here' : 'elsewhere')
        if (snapWhenFound) snap()
        snapWhenFound = false
      },
      (error) => {
        const denied = error.code === error.PERMISSION_DENIED
        // A short loss of signal does not matter while the last place is known.
        if (place && !denied) return
        // Stops, so that the next tap tries again from the start.
        stop()
        onState('none')
        if (snapWhenFound) {
          onProblem(
            denied
              ? 'Allow location access for this site in your browser to see what is near you.'
              : 'Your location could not be found. Try again in a moment.',
          )
        }
        snapWhenFound = false
      },
      { enableHighAccuracy: true, timeout: 20_000 },
    )
  }

  return {
    start,
    stop,
    /** Moves the map to the user, now or as soon as they are found. */
    nearMe() {
      if (place) {
        snap()
      } else {
        snapWhenFound = true
        onProblem('')
        start()
      }
    },
  }
}
