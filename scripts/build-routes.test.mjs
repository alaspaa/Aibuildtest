import { expect, test } from 'vitest'
import { buildRoutes } from './build-routes.mjs'

const compactDay = (offset) =>
  new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10).replaceAll('-', '')

/** Rows as the script asks for them, keyed by the columns' names. */
function reader(tables) {
  return async (table, columns, onRow) => {
    for (const row of tables[table]) onRow(...columns.map((column) => String(row[column])))
  }
}

const everyDay = Object.fromEntries(
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => [
    day,
    1,
  ]),
)
const stopTime = (trip_id, stop_sequence, departure_time, stop_id) => ({
  trip_id,
  stop_sequence,
  departure_time,
  stop_id,
  shape_dist_traveled: stop_sequence - 1,
})
const trip = (trip_id) => ({
  trip_id,
  route_id: '31M1',
  direction_id: 0,
  service_id: 's',
  shape_id: 'line',
})

test('keeps trips whole when their rows are mixed, as in the metro', async () => {
  const { files, allStops, lineRoutes } = await buildRoutes(
    reader({
      stops: ['a', 'b', 'c', 'unused'].map((id, i) => ({
        stop_id: id,
        stop_name: id.toUpperCase(),
        stop_lat: 60,
        stop_lon: 24 + i / 100,
      })),
      calendar: [
        { service_id: 's', start_date: compactDay(-2), end_date: compactDay(20), ...everyDay },
      ],
      calendar_dates: [{ service_id: 's', date: compactDay(1), exception_type: 2 }],
      trips: [trip('first'), trip('second')],
      routes: [{ route_id: '31M1', route_short_name: 'M1', route_type: 1 }],
      stop_times: [
        stopTime('first', 1, '23:56:00', 'a'),
        stopTime('second', 1, '24:06:00', 'a'),
        stopTime('first', 2, '23:58:00', 'b'),
        stopTime('second', 2, '24:08:00', 'b'),
        stopTime('first', 3, '24:01:00', 'c'),
        stopTime('second', 3, '24:11:00', 'c'),
      ],
      shapes: [0, 1, 2].map((km) => ({
        shape_id: 'line',
        shape_pt_lat: 60,
        shape_pt_lon: 24 + km / 100,
        shape_dist_traveled: km,
      })),
    }),
  )

  expect(allStops.get('a')).toEqual(['A', 60, 24, 'metro', ['31M1']])
  expect(allStops.get('unused')).toHaveLength(3)
  expect(lineRoutes).toEqual({ M1: [['metro', '31M1']] })

  const [[route, { line, patterns, dates }]] = files
  expect(line).toBe('M1')
  expect(route).toBe('31M1')
  expect(patterns).toHaveLength(1)
  expect(patterns[0]).toMatchObject({ direction: 1, stops: ['a', 'b', 'c'], minutes: [[0, 2, 5]] })
  // Every day but tomorrow, which is the third date.
  const days = (2 ** dates.length - 1) & ~0b100
  expect(patterns[0].trips).toEqual({ '23:56': [[days, 0]], '00:06': [[days, 0, 1]] })
})
