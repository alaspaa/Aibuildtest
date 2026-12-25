import { expect, test } from 'vitest'
import { describeWalk } from './walk.ts'

const station = { lat: 60.1719, lng: 24.9414 }

test.each([
  ['Kaisaniemi', { lat: 60.1716, lng: 24.9478 }, 'About 6 min walk, 450 m'],
  ['Hakaniemi', { lat: 60.179, lng: 24.9515 }, 'About 16 min walk, 1.3 km'],
  ['the same place', station, 'About 1 min walk, 50 m'],
  ['Tallinn', { lat: 59.437, lng: 24.7536 }, 'Too far to walk, about 107 km'],
])('estimates the walk to %s', (_, to, text) => {
  expect(describeWalk(station, to)).toBe(text)
})
