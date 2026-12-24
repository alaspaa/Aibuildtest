import { expect, test } from 'vitest'
import { tripAhead } from './route.ts'
import type { RouteData } from './route.ts'
import type { Vehicle } from './vehicles.ts'

// Stops a to d run east along one street. The detour goes north between b and d.
const route: RouteData = {
  stops: {
    a: ['Kamppi', 60, 24],
    b: ['Simonkatu', 60, 24.01],
    c: ['Hakaniemi', 60, 24.02],
    d: ['Ilmala', 60, 24.03],
    x: ['Detour', 60.01, 24.02],
  },
  dates: ['2026-12-23', '2026-12-24'],
  paths: {
    street: [[60, 24, 0], [60, 24.03, 3]],
    detour: [[60, 24, 0], [60, 24.01, 1], [60.01, 24.02, 3], [60, 24.03, 5]],
    back: [[60, 24.03, 0], [60, 24, 3]],
    // Runs past the last stop, and passes the start again on the way.
    loop: [[60, 24, 0], [60, 24.03, 3], [60, 24, 6], [60, 23.99, 7]],
  },
  patterns: [
    {
      direction: 1,
      stops: ['a', 'b', 'c', 'd'],
      distances: [0, 1, 2, 3],
      shape: 'street',
      starts: { '09:22': 0b01, '09:32': 0b11 },
    },
    {
      direction: 1,
      stops: ['a', 'b', 'x', 'd'],
      distances: [0, 1, 3, 5],
      shape: 'detour',
      starts: { '09:22': 0b10 },
    },
    {
      direction: 2,
      stops: ['d', 'c', 'b', 'a'],
      distances: [0, 1, 2, 3],
      shape: 'back',
      starts: { '09:22': 0b11 },
    },
  ],
}
const trip = {
  direction: 1,
  day: '2026-12-24',
  start: '09:22',
  nextStop: 'b',
  lat: 60.0001,
  lng: 24.005,
}
const ahead = (fields: object, data = route) => tripAhead(data, { ...trip, ...fields } as Vehicle)
const names = (fields: object) => ahead(fields).stops.map(({ name }) => name)
const rounded = (path: { lat: number; lng: number }[]) =>
  path.map(({ lat, lng }) => [Number(lat.toFixed(4)), Number(lng.toFixed(4))])

test('follows the way this trip takes on its day', () => {
  expect(names({})).toEqual(['Simonkatu', 'Detour', 'Ilmala'])
  expect(names({ day: '2026-12-23' })).toEqual(['Simonkatu', 'Hakaniemi', 'Ilmala'])
})

test('follows the direction', () => {
  expect(names({ direction: 2 })).toEqual(['Simonkatu', 'Kamppi'])
})

test('uses the most common way when the trip is not in the timetable', () => {
  expect(names({ day: '2027-02-01' })).toEqual(['Simonkatu', 'Hakaniemi', 'Ilmala'])
})

test('gives only the next stop when the route is not in the timetable', () => {
  const { stops, path } = ahead({}, { ...route, patterns: [] })
  expect(stops).toEqual([{ id: 'b', name: 'Simonkatu', lat: 60, lng: 24.01 }])
  expect(path).toEqual([])
})

test('gives nothing when there is no next stop', () => {
  expect(ahead({ nextStop: 'EOL' })).toEqual({ stops: [], path: [] })
  expect(ahead({ nextStop: '' })).toEqual({ stops: [], path: [] })
})

test('draws the path from the vehicle to the last stop', () => {
  expect(rounded(ahead({}).path)).toEqual([[60, 24.005], [60, 24.01], [60.01, 24.02], [60, 24.03]])
})

test('starts at the first stop while the vehicle waits there', () => {
  expect(rounded(ahead({ nextStop: 'a', lng: 23.99 }).path)[0]).toEqual([60, 24])
})

test('finds the right pass where the path uses a street twice', () => {
  const loop: RouteData = {
    ...route,
    patterns: [
      {
        direction: 1,
        stops: ['a', 'd', 'b', 'c'],
        distances: [0, 3, 5, 5.5],
        shape: 'loop',
        starts: {},
      },
    ],
  }
  expect(rounded(ahead({ nextStop: 'd' }, loop).path)).toEqual([
    [60, 24.005],
    [60, 24.03],
    [60, 24.005],
  ])
  expect(rounded(ahead({ nextStop: 'b', lng: 24.02 }, loop).path)).toEqual([
    [60, 24.02],
    [60, 24.005],
  ])
})
