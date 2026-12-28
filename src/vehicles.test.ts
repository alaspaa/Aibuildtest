import { describe, expect, test } from 'vitest'
import { describeDelay, isShown, MODES, modesToLoad, parseLines, parseVehicle, separateLines, topicsFor, vehicleTopic } from './vehicles.ts'
import type { Mode } from './vehicles.ts'

const ALL: Mode[] = MODES.map(({ id }) => id)
const topic = (mode: string) =>
  `/hfp/v2/journey/ongoing/vp/${mode}/0018/00423/2550/1/Westendinas./10:42/1465101/5/60;24/19/74/11/`
const position = (fields: object) =>
  JSON.stringify({ VP: { desi: '550', lat: 60.171, long: 24.941, hdg: 90, spd: 10, dl: -130, oday: '2026-12-24', ...fields } })

describe('parseVehicle', () => {
  test('reads a position', () => {
    expect(parseVehicle(topic('bus'), position({}), 5)).toEqual({
      id: '0018/00423',
      mode: 'bus',
      line: '550',
      lat: 60.171,
      lng: 24.941,
      heading: 90,
      destination: 'Westendinas.',
      route: '2550',
      direction: 1,
      day: '2026-12-24',
      start: '10:42',
      nextStop: '1465101',
      speed: 10,
      delay: 130,
      seenAt: 5,
    })
  })

  test('leaves out what the vehicle does not report', () => {
    const metro = parseVehicle(topic('metro'), position({ dl: null, spd: null, hdg: null }), 0)
    expect(metro).toMatchObject({ delay: null, speed: null, heading: null })
  })

  test.each([
    ['during the trip', '2026-12-24T09:30:00Z', true],
    ['on a trip from three days ago', '2026-12-27T09:30:00Z', false],
  ])('shows a vehicle %s: %s, %s', (_, now, shown) => {
    expect(parseVehicle(topic('metro'), position({}), Date.parse(now)) !== null).toBe(shown)
  })

  test('keeps trips that run after midnight, on the day before', () => {
    const night = topic('bus').replace('10:42', '03:50')
    const now = Date.parse('2026-12-25T02:30:00Z')
    expect(parseVehicle(night, position({}), now)).not.toBeNull()
  })

  test('counts U-line buses as buses', () => {
    expect(parseVehicle(topic('ubus'), position({}), 0)?.mode).toBe('bus')
  })

  test.each([
    ['no coordinates', topic('bus'), position({ lat: null, long: null })],
    ['an unknown vehicle type', topic('robot'), position({})],
    ['a damaged message', topic('bus'), '{"VP":'],
    ['another event', topic('bus'), '{"DEP":{}}'],
  ])('skips %s', (_, topicName, payload) => {
    expect(parseVehicle(topicName, payload, 0)).toBeNull()
  })
})

test.each([
  [0, 'On time'],
  [-29, 'On time'],
  [130, '2 min late'],
  [-419, '7 min early'],
  [7960, '2 h 13 min late'],
])('describes a delay of %i seconds', (delay, text) => {
  expect(describeDelay(delay)).toBe(text)
})

describe('filters', () => {
  const metro = parseVehicle(topic('metro'), position({ desi: 'M1' }), 0)!

  test('splits lines on commas and spaces', () => {
    expect(parseLines(' 7, m1  550,')).toEqual(['7', 'M1', '550'])
    expect(parseLines('7, 7')).toEqual(['7'])
  })

  test.each([
    ['7 ', '7, '],
    ['7,  ', '7, '],
    ['7,', '7,'],
    ['7 m1  550', '7, m1, 550'],
    [' ', ''],
  ])('separates lines at spaces: "%s" becomes "%s"', (typed, separated) => {
    expect(separateLines(typed)).toBe(separated)
  })

  test('goes by the type, unless there are lines', () => {
    expect(isShown(metro, ALL, [], [])).toBe(true)
    expect(isShown(metro, ALL, ['M1'], [])).toBe(true)
    expect(isShown(metro, ALL, ['M'], [])).toBe(false)
    expect(isShown(metro, ['bus'], [], [])).toBe(false)
    expect(isShown(metro, ['bus'], ['M1'], [])).toBe(true)
    expect(isShown(metro, ['metro'], ['7'], [])).toBe(false)
  })

  test('shows a picked line in its direction only, unless it is typed too', () => {
    const pick = { line: 'M1', direction: metro.direction, towards: 'East' }
    const other = { ...pick, direction: 3 - metro.direction }
    expect(isShown(metro, ALL, [], [pick])).toBe(true)
    expect(isShown(metro, ALL, [], [other])).toBe(false)
    expect(isShown(metro, ALL, [], [other, pick])).toBe(true)
    expect(isShown(metro, ALL, ['M1'], [other])).toBe(true)
    expect(isShown(metro, ALL, ['M2'], [other])).toBe(false)
  })
})

test('loads the types that the chosen lines need', () => {
  const pick = { line: 'M1', direction: 1, towards: 'East' }
  const outline = { mode: 'metro' as const, destination: 'Vuosaari', routes: ['31M1'] }
  expect(modesToLoad(['bus'], [], [])).toEqual(['bus'])
  expect(modesToLoad(['bus'], [], [{ ...pick, outline }])).toEqual(['metro'])
  expect(modesToLoad(['bus'], [], [pick])).toEqual(ALL)
  expect(modesToLoad([], ['7'], [{ ...pick, outline }])).toEqual(ALL)
})

describe('topicsFor', () => {
  const street = { west: 24.938, south: 60.172, east: 24.941, north: 60.174 }
  const city = { west: 24.88, south: 60.12, east: 25.02, north: 60.22 }
  const region = { west: 24, south: 59.9, east: 25.6, north: 60.6 }

  test('gets every update for the small area on screen when zoomed in', () => {
    expect(topicsFor(street, ALL)).toEqual([
      '/hfp/v2/journey/ongoing/vp/+/+/+/+/+/+/+/+/+/60;24/19/73/#',
      '/hfp/v2/journey/ongoing/vp/+/+/+/+/+/+/+/+/+/60;24/19/74/#',
    ])
  })

  test('gets only larger moves when zoomed out, across a whole degree', () => {
    const topics = topicsFor(city, ALL)
    expect(topics).toContain('/hfp/v2/journey/ongoing/vp/+/+/+/+/+/+/+/+/3/60;25/20/#')
    expect(topics.some((name) => name.includes('/+/60;'))).toBe(false)
    expect(topics).toHaveLength(6 * 4)
  })

  test('asks for the whole region when it is all in view', () => {
    expect(topicsFor(region, ['tram'])).toEqual(
      ['0', '1', '2', '3'].map(
        (level) => `/hfp/v2/journey/ongoing/vp/tram/+/+/+/+/+/+/+/${level}/#`,
      ),
    )
  })

  test('asks only for the chosen types', () => {
    const modes = topicsFor(street, ['bus']).map((name) => name.split('/')[6])
    expect(new Set(modes)).toEqual(new Set(['bus', 'ubus']))
    expect(topicsFor(street, [])).toEqual([])
  })
})

test('follows one vehicle by its id', () => {
  const { id } = parseVehicle(topic('bus'), position({}), 0)!
  expect(vehicleTopic(id)).toBe('/hfp/v2/journey/ongoing/vp/+/0018/00423/#')
})
