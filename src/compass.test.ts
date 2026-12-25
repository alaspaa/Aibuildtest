import { expect, test } from 'vitest'
import { headingOf } from './compass.ts'

const event = (fields: object) =>
  ({ alpha: null, absolute: false, ...fields }) as DeviceOrientationEvent

test.each([
  ['Android, facing east', { alpha: 270, absolute: true }, 0, 90],
  ['Android, facing north', { alpha: 0, absolute: true }, 0, 0],
  ['Android on its side', { alpha: 0, absolute: true }, 90, 90],
  ['iPhone', { alpha: 12, webkitCompassHeading: 350 }, 0, 350],
  ['iPhone on its side', { webkitCompassHeading: 350 }, -90, 260],
  ['a direction that does not start from north', { alpha: 270 }, 0, null],
  ['a computer without a compass', { absolute: true }, 0, null],
])('reads the heading: %s', (_, fields, angle, heading) => {
  expect(headingOf(event(fields), angle)).toBe(heading)
})
