import { afterEach, expect, test, vi } from 'vitest'
import { loadView, placeIfAllowed, saveView } from './view.ts'

const helsinki = { lat: 60.1712, lng: 24.9414, zoom: 13 }
const espoo = { lat: 60.2055, lng: 24.6559, zoom: 15 }
const tallinn = { lat: 59.437, lng: 24.7536, zoom: 12 }

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('opens in Helsinki the first time, then at the last view', () => {
  expect(loadView()).toEqual(helsinki)
  saveView(espoo)
  expect(loadView()).toEqual(espoo)
})

test('does not remember a view without HSL vehicles', () => {
  saveView(espoo)
  saveView(tallinn)
  expect(loadView()).toEqual(espoo)
})

test.each(['{bad', 'null', '{}', '{"lat":"60.2","zoom":null}'])(
  'opens in Helsinki when the saved view is %s',
  (saved) => {
    localStorage.setItem('map-view', saved)
    expect(loadView()).toEqual(helsinki)
  },
)

function stubBrowser(state: string) {
  const getCurrentPosition = vi.fn((resolve: (position: unknown) => void) =>
    resolve({ coords: { latitude: 60.2, longitude: 24.7 } }),
  )
  vi.stubGlobal('navigator', {
    permissions: { query: async () => ({ state }) },
    geolocation: { getCurrentPosition },
  })
  return getCurrentPosition
}

test('finds the user when the browser already allows it', async () => {
  stubBrowser('granted')
  expect(await placeIfAllowed()).toEqual({ lat: 60.2, lng: 24.7 })
})

test.each(['prompt', 'denied'])('never asks for the location when it is "%s"', async (state) => {
  const getCurrentPosition = stubBrowser(state)
  expect(await placeIfAllowed()).toBeNull()
  expect(getCurrentPosition).not.toHaveBeenCalled()
})
