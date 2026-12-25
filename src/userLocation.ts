import { Marker } from 'maplibre-gl'
import type { Map } from 'maplibre-gl'
import { askForCompass, watchHeading } from './compass.ts'
import { isInHslArea } from './view.ts'

/** "here" is inside the HSL area, "elsewhere" is outside it. */
type LocationState = 'unknown' | 'searching' | 'here' | 'elsewhere' | 'none'

export type UserLocation = {
  state: LocationState
  place: { lat: number; lng: number } | null
}

const NEAR_ZOOM = 14

type Options = {
  onLocation: (location: UserLocation) => void
  onProblem: (problem: string) => void
}

/** Shows the user on the map as a dot, and moves the map to them when asked. */
export function trackUser(map: Map, { onLocation, onProblem }: Options) {
  let watch: number | null = null
  let place: UserLocation['place'] = null
  // Whether the user asked, and so should hear when it fails.
  let asked = false
  let snapWhenFound = false
  const element = document.createElement('div')
  element.className = 'user-marker'
  // Turns with the map, so that it keeps pointing the right way.
  const marker = new Marker({ element, rotationAlignment: 'map' })
  let stopHeading: (() => void) | null = null

  function snap() {
    if (!place) return
    map.flyTo({ center: place, zoom: Math.max(map.getZoom(), NEAR_ZOOM), bearing: 0 })
    onProblem(
      isInHslArea(place) ? '' : 'You are outside the HSL area, so there are no vehicles near you.',
    )
  }

  function stop() {
    if (watch !== null) navigator.geolocation.clearWatch(watch)
    watch = null
    place = null
    marker.remove()
    stopHeading?.()
    stopHeading = null
  }

  function start() {
    if (watch !== null) return
    onLocation({ state: 'searching', place: null })
    stopHeading = watchHeading((heading) => {
      element.classList.add('has-heading')
      marker.setRotation(heading)
    })
    watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        place = { lat: coords.latitude, lng: coords.longitude }
        marker.setLngLat(place).addTo(map)
        onLocation({ state: isInHslArea(place) ? 'here' : 'elsewhere', place })
        if (snapWhenFound) snap()
        snapWhenFound = false
        asked = false
      },
      (error) => {
        const denied = error.code === error.PERMISSION_DENIED
        // A short loss of signal does not matter while the last place is known.
        if (place && !denied) return
        // Stops, so that the next tap tries again from the start.
        stop()
        onLocation({ state: 'none', place: null })
        if (asked) {
          onProblem(
            denied
              ? 'Allow location access for this site in your browser to see what is near you.'
              : 'Your location could not be found. Try again in a moment.',
          )
        }
        snapWhenFound = false
        asked = false
      },
      { enableHighAccuracy: true, timeout: 20_000 },
    )
  }

  /** Finds the user without moving the map, and says so if that fails. */
  function find() {
    asked = true
    onProblem('')
    start()
  }

  return {
    start,
    stop,
    find,
    /** Moves the map to the user with north up, now or as soon as they are found. */
    nearMe() {
      askForCompass()
      if (place) {
        snap()
      } else {
        snapWhenFound = true
        find()
      }
    },
  }
}
