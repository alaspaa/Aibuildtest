// Turns HSL's timetable package (GTFS) into one small file per route, with its stops, times and path,
// a file with all stops, and one that tells which routes each line has.
// Usage: npm run routes [-- path/to/hsl.zip]. Without a path, the latest package is downloaded.
// Needs the unzip command.
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

const GTFS_URL = 'https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip'
// Raise the version when the format changes, so that pages still open with the old code
// find no files instead of files they can't read. src/route.ts has the same path.
const OUTPUT = 'public/timetable/v1'
/** Later timetables are left out, because they can hold stops that are not in use yet. */
const DAYS_AHEAD = 7
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_ROUTES = 200
/** How far a simplified path may be from the real one, in metres. */
const PATH_TOLERANCE = 3
/** GTFS route types to the app's vehicle types. All others are buses. */
const MODES = { 0: 'tram', 900: 'tram', 1: 'metro', 109: 'train', 4: 'ferry' }
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

function splitCsv(line) {
  if (!line.includes('"')) return line.split(',')
  const fields = []
  for (const [, quoted, plain] of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) {
    fields.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'))
  }
  return fields
}

/** Calls onRow with the wanted columns of each row, in the order they were asked for. */
async function readTable(zip, table, columns, onRow) {
  const unzip = spawn('unzip', ['-p', zip, `${table}.txt`], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const finished = new Promise((resolve, reject) => {
    unzip.on('error', reject)
    unzip.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`unzip failed on ${table}.txt (${code})`)),
    )
  })
  finished.catch(() => {})
  let indexes = null
  for await (const line of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
    if (!indexes) {
      const header = splitCsv(line.replace(/^\uFEFF/, ''))
      indexes = columns.map((column) => header.indexOf(column))
      if (indexes.includes(-1)) throw new Error(`${table}.txt lacks one of: ${columns}`)
    } else if (line) {
      const fields = splitCsv(line)
      onRow(...indexes.map((index) => fields[index]))
    }
  }
  await finished
}

/** Metres from a point to the line between two others. Points are [lat, lng, km along the path]. */
function distanceToLine([lat, lng], [latA, lngA], [latB, lngB]) {
  const metresPerLat = 111_320
  const metresPerLng = metresPerLat * Math.cos((lat * Math.PI) / 180)
  const x = (lngB - lngA) * metresPerLng
  const y = (latB - latA) * metresPerLat
  const px = (lng - lngA) * metresPerLng
  const py = (lat - latA) * metresPerLat
  const length = x * x + y * y
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, (px * x + py * y) / length))
  return Math.hypot(px - along * x, py - along * y)
}

/** Drops the points that a straight line can stand in for (Douglas-Peucker). */
function simplify(points) {
  const keep = new Set([0, points.length - 1])
  const parts = [[0, points.length - 1]]
  while (parts.length > 0) {
    const [first, last] = parts.pop()
    let farthest = -1
    let distance = PATH_TOLERANCE
    for (let i = first + 1; i < last; i++) {
      const candidate = distanceToLine(points[i], points[first], points[last])
      if (candidate > distance) {
        farthest = i
        distance = candidate
      }
    }
    if (farthest === -1) continue
    keep.add(farthest)
    parts.push([first, farthest], [farthest, last])
  }
  return points.filter((_, i) => keep.has(i))
}

const round = (degrees) => Math.round(degrees * 1e5) / 1e5

/** The read function gives the rows of a timetable table, like readTable without the zip. */
export async function buildRoutes(read) {
  // Yesterday is included for trips that run past midnight.
  const dates = Array.from({ length: DAYS_AHEAD + 2 }, (_, day) =>
    new Date(Date.now() + (day - 1) * DAY_MS).toISOString().slice(0, 10),
  )
  const compactDates = dates.map((date) => date.replaceAll('-', ''))

  const allStops = new Map()
  // Service id to the days it runs, as one bit for each of the dates above.
  const services = new Map()
  const trips = new Map()
  await read(
    'stops',
    ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'],
    (id, name, lat, lng) => allStops.set(id, [name, round(Number(lat)), round(Number(lng))]),
  )
  await read(
    'calendar',
    ['service_id', 'start_date', 'end_date', ...WEEKDAYS],
    (id, start, end, ...days) => {
      const mask = compactDates.reduce((bits, date, i) => {
        const weekday = (new Date(dates[i]).getUTCDay() + 6) % 7
        return date >= start && date <= end && days[weekday] === '1' ? bits | (1 << i) : bits
      }, 0)
      services.set(id, mask)
    },
  )
  // Holidays: 1 adds a day to the service, 2 removes it.
  await read(
    'calendar_dates',
    ['service_id', 'date', 'exception_type'],
    (id, date, type) => {
      const day = compactDates.indexOf(date)
      if (day === -1) return
      const mask = services.get(id) ?? 0
      services.set(id, type === '1' ? mask | (1 << day) : mask & ~(1 << day))
    },
  )
  await read(
    'trips',
    ['trip_id', 'route_id', 'direction_id', 'service_id', 'shape_id'],
    (id, route, direction, service, shape) => {
      const days = services.get(service)
      // The live feed numbers directions 1 and 2, the timetable 0 and 1.
      if (days) trips.set(id, { route, direction: Number(direction) + 1, days, shape, stops: [] })
    },
  )

  const routes = new Map()

  function addTrip(trip) {
    const { stops } = trip
    if (stops.length === 0) return
    stops.sort((a, b) => a[0] - b[0])
    const ids = stops.map(([, id]) => id)
    const departures = stops.map(([, , , departure]) => departure)
    const key = `${trip.direction}|${ids}`
    if (!routes.has(trip.route)) routes.set(trip.route, new Map())
    const patterns = routes.get(trip.route)
    if (!patterns.has(key)) {
      patterns.set(key, {
        direction: trip.direction,
        stops: ids,
        // How far along the path each stop is, in kilometres.
        distances: stops.map(([, , distance]) => distance),
        shape: trip.shape,
        // Minutes from the trip's start to each stop. Many trips share the same ones.
        minutes: [],
        // Start time to the trips that leave then: the days they run, their minutes, and
        // a 1 when they leave after midnight, on the day after the one they count to.
        trips: {},
      })
    }
    const { minutes, trips } = patterns.get(key)
    const taken = departures.map((departure) => departure - departures[0])
    let index = minutes.findIndex((other) => other.every((value, i) => value === taken[i]))
    if (index === -1) index = minutes.push(taken) - 1

    // The timetable counts past 24:00, the live feed starts over from 00:00.
    const pad = (number) => String(number).padStart(2, '0')
    const start = `${pad(Math.floor(departures[0] / 60) % 24)}:${pad(departures[0] % 60)}`
    trips[start] ??= []
    const late = departures[0] >= 24 * 60 ? [1] : []
    const same = trips[start].find(
      ([, other, ...otherLate]) => other === index && otherLate.length === late.length,
    )
    if (same) same[0] |= trip.days
    else trips[start].push([trip.days, index, ...late])
  }

  await read(
    'stop_times',
    ['trip_id', 'departure_time', 'stop_id', 'stop_sequence', 'shape_dist_traveled'],
    (id, departure, stop, sequence, distance) => {
      const [hours, minutes] = departure.split(':')
      // The rows of different trips can be mixed, so a trip is complete only at the end.
      trips
        .get(id)
        ?.stops.push([Number(sequence), stop, Number(distance), Number(hours) * 60 + Number(minutes)])
    },
  )
  for (const trip of trips.values()) addTrip(trip)

  // Adds a type and routes to each stop. Stops without them are not in use in the coming days.
  const lines = new Map()
  // Line to its routes, each with the type.
  const lineRoutes = {}
  await read('routes', ['route_id', 'route_short_name', 'route_type'], (id, line, type) => {
    lines.set(id, line)
    const mode = MODES[type] ?? 'bus'
    if (routes.has(id)) (lineRoutes[line.toUpperCase()] ??= []).push([mode, id])
    for (const stop of new Set([...(routes.get(id)?.values() ?? [])].flatMap(({ stops }) => stops))) {
      const fields = allStops.get(stop)
      fields[3] ??= mode
      fields[4] ??= []
      fields[4].push(id)
    }
  })

  const shapes = new Map()
  for (const patterns of routes.values()) {
    for (const { shape } of patterns.values()) shapes.set(shape, [])
  }
  await read(
    'shapes',
    ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_dist_traveled'],
    (id, lat, lng, distance) => {
      shapes.get(id)?.push([round(Number(lat)), round(Number(lng)), Number(distance)])
    },
  )
  for (const [id, points] of shapes) {
    if (points.length < 2) throw new Error(`Path ${id} has ${points.length} points`)
    points.sort((a, b) => a[2] - b[2])
    shapes.set(id, simplify(points))
  }

  const files = [...routes].map(([route, patterns]) => {
    const sorted = [...patterns.values()].sort(
      (a, b) => Object.keys(b.trips).length - Object.keys(a.trips).length,
    )
    const used = new Set(sorted.flatMap(({ stops }) => stops))
    const stops = Object.fromEntries([...used].map((id) => [id, allStops.get(id).slice(0, 3)]))
    const paths = Object.fromEntries(sorted.map(({ shape }) => [shape, shapes.get(shape)]))
    return [route, { line: lines.get(route), stops, dates, paths, patterns: sorted }]
  })
  return { files, allStops, lineRoutes }
}

async function main() {
  const temporary = await mkdtemp(join(tmpdir(), 'gtfs-'))
  try {
    let zip = process.argv[2]
    if (!zip) {
      zip = join(temporary, 'hsl.zip')
      const response = await fetch(GTFS_URL)
      if (!response.ok) throw new Error(`${GTFS_URL} answered ${response.status}`)
      await pipeline(Readable.fromWeb(response.body), createWriteStream(zip))
    }
    const { files, allStops, lineRoutes } = await buildRoutes((...table) => readTable(zip, ...table))
    if (files.length < MIN_ROUTES) throw new Error(`Only ${files.length} routes in the timetable`)

    await rm('public/timetable', { recursive: true, force: true })
    await mkdir(OUTPUT, { recursive: true })
    for (const [route, data] of files) {
      await writeFile(join(OUTPUT, `${route}.json`), JSON.stringify(data))
    }
    await writeFile(join(OUTPUT, '_stops.json'), JSON.stringify(Object.fromEntries(allStops)))
    await writeFile(join(OUTPUT, '_lines.json'), JSON.stringify(lineRoutes))
    console.log(`Wrote ${files.length} routes to ${OUTPUT}`)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
