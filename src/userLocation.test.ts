import type { Map } from 'maplibre-gl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { trackUser } from './userLocation.ts'

vi.mock('maplibre-gl', () => ({
  Marker: class {
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {}
  },
}))

type Report = (value: unknown) => void
let found: Report
let failed: Report
const watchPosition = vi.fn((onFound: Report, onError: Report) => {
  found = onFound
  failed = onError
  return 1
})
const clearWatch = vi.fn()
const flyTo = vi.fn()
const onState = vi.fn()
const onProblem = vi.fn()
const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } })
const track = () =>
  trackUser({ flyTo, getZoom: () => 13 } as unknown as Map, { onState, onProblem })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('navigator', { geolocation: { watchPosition, clearWatch } })
})
afterEach(() => vi.unstubAllGlobals())

test('moves to the user once found, and again on every tap', () => {
  const user = track()
  user.nearMe()
  expect(onState).toHaveBeenLastCalledWith('searching')
  found(at(60.2, 24.7))
  expect(onState).toHaveBeenLastCalledWith('here')
  expect(flyTo).toHaveBeenLastCalledWith({ center: { lat: 60.2, lng: 24.7 }, zoom: 14 })

  // Walking does not drag the map along.
  found(at(60.3, 24.8))
  expect(flyTo).toHaveBeenCalledTimes(1)

  user.nearMe()
  user.nearMe()
  expect(flyTo).toHaveBeenCalledTimes(3)
  expect(flyTo).toHaveBeenLastCalledWith({ center: { lat: 60.3, lng: 24.8 }, zoom: 14 })
  expect(watchPosition).toHaveBeenCalledTimes(1)
})

test('says so when the user is outside the HSL area', () => {
  track().nearMe()
  found(at(59.437, 24.75))
  expect(onState).toHaveBeenLastCalledWith('elsewhere')
  expect(onProblem).toHaveBeenLastCalledWith(expect.stringContaining('outside the HSL area'))
})

test('explains a refusal, and tries again on the next tap', () => {
  const user = track()
  user.nearMe()
  failed({ code: 1, PERMISSION_DENIED: 1 })
  expect(onState).toHaveBeenLastCalledWith('none')
  expect(onProblem).toHaveBeenLastCalledWith(expect.stringContaining('Allow location access'))

  user.nearMe()
  expect(watchPosition).toHaveBeenCalledTimes(2)
})

test('keeps the last place through a short loss of signal', () => {
  const user = track()
  user.nearMe()
  found(at(60.2, 24.7))
  failed({ code: 3, PERMISSION_DENIED: 1 })
  expect(onState).toHaveBeenLastCalledWith('here')
  user.nearMe()
  expect(flyTo).toHaveBeenCalledTimes(2)
})
