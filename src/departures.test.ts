import { describe, expect, test } from 'vitest'
import { linesAt, scheduleAt, waysFrom } from './departures.ts'
import type { RouteData } from './route.ts'
import type { MapStop } from './stops.ts'

const at = (time: string) => Date.parse(`2026-12-24T${time}:00+02:00`)
const route = (line: string, trips: RouteData['patterns'][number]['trips']): RouteData => ({
  line,
  stops: { a: ['Kamppi', 60, 24], b: ['Simonkatu', 60, 24.01], c: ['Ilmala', 60, 24.02] },
  dates: ['2026-12-23', '2026-12-24', '2026-12-25'],
  paths: {},
  patterns: [
    {
      direction: 1,
      stops: ['a', 'b', 'c'],
      distances: [0, 1, 2],
      shape: '',
      minutes: [[0, 2, 4]],
      trips,
    },
  ],
})
const [TODAY, YESTERDAY, TOMORROW] = [0b010, 0b001, 0b100]

test('lists the next departures, the soonest line first', () => {
  const routes = [
    route('9', { '09:30': [[TODAY, 0]], '09:00': [[TODAY, 0]], '10:00': [[TODAY, 0]] }),
    route('7', { '09:20': [[TODAY, 0]], '09:25': [[TOMORROW, 0]] }),
  ]
  expect(linesAt(['b'], routes, at('09:22'))).toMatchObject([
    { line: '7', destination: 'Ilmala', times: ['09:22'], departures: 1 },
    { line: '9', destination: 'Ilmala', times: ['09:32', '10:02'], departures: 2 },
  ])
})

test('counts trips after midnight to the day before', () => {
  const night = route('9N', { '00:30': [[YESTERDAY | TODAY, 0, 1]] })
  expect(linesAt(['a'], [night], at('00:10'))?.[0].times).toEqual(['00:30'])
  expect(linesAt(['a'], [night], at('23:50'))?.[0].times).toEqual(['00:30'])
  const early = route('9', { '00:30': [[YESTERDAY, 0]] })
  expect(linesAt(['a'], [early], at('00:10'))).toEqual([])
})

test('leaves out lines that do not leave within 6 hours', () => {
  const routes = [
    route('8', { '15:23': [[TODAY, 0]] }),
    route('9', { '15:22': [[TODAY, 0]] }),
    route('10', { '09:00': [[TODAY, 0]] }),
  ]
  expect(linesAt(['a'], routes, at('09:22'))?.map(({ line }) => line)).toEqual(['9'])
})

test('gives nothing when the timetable does not reach today', () => {
  const old = { ...route('9', { '09:30': [[TODAY, 0]] }), dates: ['2026-12-01'] }
  expect(linesAt(['a'], [old], at('09:22'))).toBeNull()
})

test('leaves out trips that end at the stop', () => {
  expect(linesAt(['c'], [route('9', { '09:30': [[TODAY, 0]] })], at('09:22'))).toEqual([])
})

test('gives the whole day of one line, with the night after it', () => {
  const line = { line: '9', direction: 1, destination: 'Ilmala' }
  const routes = [
    route('9', {
      '05:10': [[TODAY | TOMORROW, 0]],
      '09:30': [[TODAY, 0]],
      '10:00': [[TOMORROW, 0]],
      '00:30': [[YESTERDAY | TODAY, 0, 1]],
    }),
    route('7', { '09:25': [[TODAY, 0]] }),
  ]
  const today = {
    date: '2026-12-24',
    departures: [
      { time: '05:12', past: true },
      { time: '09:32', past: false },
      { time: '00:32', past: false },
    ],
  }
  expect(scheduleAt(['b'], routes, at('09:32'), line)).toEqual(today)
  // At night, the evening before still counts.
  expect(scheduleAt(['b'], routes, at('00:10'), line)).toEqual({
    date: '2026-12-23',
    departures: [{ time: '00:32', past: false }],
  })
  expect(scheduleAt(['b'], [{ ...routes[0], dates: ['2026-12-01'] }], at('09:32'), line)).toBeNull()
})

describe('waysFrom', () => {
  const there = route('M1', { '09:30': [[TODAY, 0]] })
  const back: RouteData = {
    ...there,
    patterns: [{ ...there.patterns[0], direction: 2, stops: ['c', 'x', 'a'] }],
    stops: { ...there.stops, x: ['Simonkatu', 60, 24.01] },
  }
  const stop = (mode: MapStop['mode']): MapStop => ({
    id: 'b',
    name: 'Simonkatu',
    mode,
    lat: 60,
    lng: 24.01,
    routes: [],
    parts: [
      { id: 'b', lat: 60, lng: 24.01 },
      { id: 'x', lat: 60, lng: 24.01 },
    ],
  })
  const summary = (mode: MapStop['mode'], routes: RouteData[]) =>
    waysFrom(stop(mode), routes, at('09:22'))?.map(({ id, label }) => [id, label])

  test('goes by direction at stations and by side on streets, the western way first', () => {
    expect(summary('metro', [there, back])).toEqual([
      ['2', 'West'],
      ['1', 'East'],
    ])
    expect(summary('train', [there, back])).toEqual([
      ['2', 'Kamppi'],
      ['1', 'Ilmala'],
    ])
    expect(summary('bus', [there, back])).toEqual([
      ['x', 'Kamppi'],
      ['b', 'Ilmala'],
    ])
  })

  test('names a direction by what only it reaches', () => {
    const ring = { ...route('I', { '09:30': [[TODAY, 0]] }) }
    ring.stops = { ...ring.stops, c: ['Kamppi', 60, 24.02] }
    expect(summary('train', [there, ring, back])).toEqual([
      ['2', 'Kamppi'],
      ['1', 'Ilmala'],
    ])
  })

  test('leaves out a direction in which nothing leaves', () => {
    expect(summary('metro', [there])).toEqual([['1', 'East']])
  })
})
