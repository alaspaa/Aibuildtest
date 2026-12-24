import { expect, test } from 'vitest'
import { upcomingStops } from './stops.ts'
import type { RouteStops } from './stops.ts'
import type { Vehicle } from './vehicles.ts'

const route: RouteStops = {
  names: { a: 'Kamppi', b: 'Simonkatu', c: 'Hakaniemi', d: 'Ilmala', x: 'Detour' },
  dates: ['2026-12-23', '2026-12-24'],
  patterns: [
    { direction: 1, stops: ['a', 'b', 'c', 'd'], starts: { '09:22': 0b01, '09:32': 0b11 } },
    { direction: 1, stops: ['a', 'b', 'x', 'd'], starts: { '09:22': 0b10 } },
    { direction: 2, stops: ['d', 'c', 'b', 'a'], starts: { '09:22': 0b11 } },
  ],
}
const trip = { direction: 1, day: '2026-12-24', start: '09:22', nextStop: 'b' }
const names = (stops: RouteStops, fields: object) =>
  upcomingStops(stops, { ...trip, ...fields } as Vehicle).map(({ name }) => name)

test('follows the way this trip takes on its day', () => {
  expect(names(route, {})).toEqual(['Simonkatu', 'Detour', 'Ilmala'])
  expect(names(route, { day: '2026-12-23' })).toEqual(['Simonkatu', 'Hakaniemi', 'Ilmala'])
})

test('follows the direction', () => {
  expect(names(route, { direction: 2 })).toEqual(['Simonkatu', 'Kamppi'])
})

test('uses the most common way when the trip is not in the timetable', () => {
  expect(names(route, { day: '2027-02-01' })).toEqual(['Simonkatu', 'Hakaniemi', 'Ilmala'])
})

test('gives only the next stop when the route is not in the timetable', () => {
  expect(names({ ...route, patterns: [] }, {})).toEqual(['Simonkatu'])
})

test('gives nothing when there is no next stop', () => {
  expect(names(route, { nextStop: 'EOL' })).toEqual([])
  expect(names(route, { nextStop: '' })).toEqual([])
})
