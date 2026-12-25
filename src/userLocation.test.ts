import type { Map } from 'maplibre-gl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { trackUser } from './userLocation.ts'

const setRotation = vi.hoisted(() => vi.fn())
vi.mock('maplibre-gl', () => ({
  Marker: class {
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {}
    setRotation = setRotation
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
const onLocation = vi.fn()
const onProblem = vi.fn()
const at = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } })
const tracked: ReturnType<typeof trackUser>[] = []
function track() {
  const user = trackUser({ flyTo, getZoom: () => 13 } as unknown as Map, { onLocation, onProblem })
  tracked.push(user)
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('navigator', { geolocation: { watchPosition, clearWatch } })
})
afterEach(() => {
  // Each one listens to the compass until it is stopped.
  for (const user of tracked.splice(0)) user.stop()
  vi.unstubAllGlobals()
})

test('moves to the user once found, and again on every tap', () => {
  const user = track()
  user.nearMe()
  expect(onLocation).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'searching' }))
  found(at(60.2, 24.7))
  expect(onLocation).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'here' }))
  expect(flyTo).toHaveBeenLastCalledWith({ center: { lat: 60.2, lng: 24.7 }, zoom: 14, bearing: 0 })

  // Walking does not drag the map along.
  found(at(60.3, 24.8))
  expect(flyTo).toHaveBeenCalledTimes(1)

  user.nearMe()
  user.nearMe()
  expect(flyTo).toHaveBeenCalledTimes(3)
  expect(flyTo).toHaveBeenLastCalledWith({ center: { lat: 60.3, lng: 24.8 }, zoom: 14, bearing: 0 })
  expect(watchPosition).toHaveBeenCalledTimes(1)
})

test('says so when the user is outside the HSL area', () => {
  track().nearMe()
  found(at(59.437, 24.75))
  expect(onLocation).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'elsewhere' }))
  expect(onProblem).toHaveBeenLastCalledWith(expect.stringContaining('outside the HSL area'))
})

test('explains a refusal, and tries again on the next tap', () => {
  const user = track()
  user.nearMe()
  failed({ code: 1, PERMISSION_DENIED: 1 })
  expect(onLocation).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'none' }))
  expect(onProblem).toHaveBeenLastCalledWith(expect.stringContaining('Allow location access'))

  user.nearMe()
  expect(watchPosition).toHaveBeenCalledTimes(2)
})

test('keeps the last place through a short loss of signal', () => {
  const user = track()
  user.nearMe()
  found(at(60.2, 24.7))
  failed({ code: 3, PERMISSION_DENIED: 1 })
  expect(onLocation).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'here' }))
  user.nearMe()
  expect(flyTo).toHaveBeenCalledTimes(2)
})

test('can find the user without moving the map', () => {
  track().find()
  found(at(60.2, 24.7))
  expect(onLocation).toHaveBeenLastCalledWith({ state: 'here', place: { lat: 60.2, lng: 24.7 } })
  expect(flyTo).not.toHaveBeenCalled()
})

test('points the marker where the phone points', () => {
  const user = track()
  user.nearMe()
  const turn = (alpha: number) =>
    window.dispatchEvent(
      Object.assign(new Event('deviceorientation'), { alpha, absolute: true }),
    )
  turn(270)
  turn(269)
  expect(setRotation).toHaveBeenCalledTimes(1)
  expect(setRotation).toHaveBeenLastCalledWith(90)

  user.stop()
  turn(180)
  expect(setRotation).toHaveBeenCalledTimes(1)
})
