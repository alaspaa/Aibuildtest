import { expect, test } from 'vitest'
import { linesAt } from './departures.ts'
import type { RouteData } from './route.ts'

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
  expect(linesAt('b', routes, at('09:22'))).toEqual([
    { line: '7', destination: 'Ilmala', times: ['09:22'] },
    { line: '9', destination: 'Ilmala', times: ['09:32', '10:02'] },
  ])
})

test('counts trips after midnight to the day before', () => {
  const night = route('9N', { '00:30': [[YESTERDAY | TODAY, 0, 1]] })
  expect(linesAt('a', [night], at('00:10'))?.[0].times).toEqual(['00:30'])
  expect(linesAt('a', [night], at('23:50'))?.[0].times).toEqual(['00:30'])
  const early = route('9', { '00:30': [[YESTERDAY, 0]] })
  expect(linesAt('a', [early], at('00:10'))).toEqual([])
})

test('leaves out lines that do not leave within 6 hours', () => {
  const routes = [
    route('8', { '15:23': [[TODAY, 0]] }),
    route('9', { '15:22': [[TODAY, 0]] }),
    route('10', { '09:00': [[TODAY, 0]] }),
  ]
  expect(linesAt('a', routes, at('09:22'))?.map(({ line }) => line)).toEqual(['9'])
})

test('gives nothing when the timetable does not reach today', () => {
  const old = { ...route('9', { '09:30': [[TODAY, 0]] }), dates: ['2026-12-01'] }
  expect(linesAt('a', [old], at('09:22'))).toBeNull()
})

test('leaves out trips that end at the stop', () => {
  expect(linesAt('c', [route('9', { '09:30': [[TODAY, 0]] })], at('09:22'))).toEqual([])
})
