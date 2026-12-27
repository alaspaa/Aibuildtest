import { expect, test } from 'vitest'
import { groupStops } from './stops.ts'
import type { SingleStop } from './stops.ts'

// One thousandth of a degree of latitude is 111 metres.
const stop = (id: string, mode: SingleStop['mode'], lat: number, name = 'Kamppi') => ({
  id,
  name,
  mode,
  lat,
  lng: 24.93,
  routes: [`route ${id}`],
})
const grouped = (...stops: SingleStop[]) =>
  groupStops(stops).map(({ parts }) => parts.map(({ id }) => id).join('+'))

test('combines all platforms of a station', () => {
  const platforms = [stop('a', 'train', 60), stop('b', 'train', 60.001), stop('c', 'train', 60.002)]
  expect(grouped(...platforms)).toEqual(['a+b+c'])
  expect(groupStops(platforms)[0]).toMatchObject({
    name: 'Kamppi',
    lat: expect.closeTo(60.001, 6),
    routes: ['route a', 'route b', 'route c'],
  })
})

test('combines stops that face each other, but not those further apart', () => {
  expect(grouped(stop('a', 'bus', 60), stop('b', 'bus', 60.0004))).toEqual(['a+b'])
  expect(grouped(stop('a', 'bus', 60), stop('b', 'bus', 60.001))).toEqual(['a', 'b'])
})

test('keeps bus terminals, other names, types and places apart', () => {
  const platforms = [stop('a', 'bus', 60), stop('b', 'bus', 60.0002), stop('c', 'bus', 60.0004)]
  expect(grouped(...platforms)).toEqual(['a', 'b', 'c'])
  expect(grouped(stop('a', 'bus', 60), stop('b', 'tram', 60))).toEqual(['a', 'b'])
  expect(grouped(stop('a', 'bus', 60), stop('b', 'bus', 60, 'Simonkatu'))).toEqual(['a', 'b'])
  expect(grouped(stop('a', 'metro', 60), stop('b', 'metro', 60.1))).toEqual(['a', 'b'])
})
