// Turns HSL's timetable package (GTFS) into one small file per route, with the stops in order,
// and a file with the names of all stops.
// Usage: npm run stops [-- path/to/hsl.zip]. Without a path, the latest package is downloaded.
// Needs the unzip command.
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const GTFS_URL = 'https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip'
const OUTPUT = 'public/stops'
/** Later timetables are left out, because they can hold stops that are not in use yet. */
const DAYS_AHEAD = 7
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_ROUTES = 200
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

async function buildRoutes(zip) {
  // Yesterday is included for trips that run past midnight.
  const dates = Array.from({ length: DAYS_AHEAD + 2 }, (_, day) =>
    new Date(Date.now() + (day - 1) * DAY_MS).toISOString().slice(0, 10),
  )
  const compactDates = dates.map((date) => date.replaceAll('-', ''))

  const stopNames = new Map()
  // Service id to the days it runs, as one bit for each of the dates above.
  const services = new Map()
  const trips = new Map()
  await readTable(zip, 'stops', ['stop_id', 'stop_name'], (id, name) => stopNames.set(id, name))
  await readTable(
    zip,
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
  await readTable(
    zip,
    'calendar_dates',
    ['service_id', 'date', 'exception_type'],
    (id, date, type) => {
      const day = compactDates.indexOf(date)
      if (day === -1) return
      const mask = services.get(id) ?? 0
      services.set(id, type === '1' ? mask | (1 << day) : mask & ~(1 << day))
    },
  )
  await readTable(
    zip,
    'trips',
    ['trip_id', 'route_id', 'direction_id', 'service_id'],
    (id, route, direction, service) => {
      const days = services.get(service)
      // The live feed numbers directions 1 and 2, the timetable 0 and 1.
      if (days) trips.set(id, { route, direction: Number(direction) + 1, days })
    },
  )

  const routes = new Map()
  let tripId = null
  let trip = null
  let start = ''
  let stops = []

  function finishTrip() {
    if (!trip || stops.length === 0) return
    const ids = stops.sort((a, b) => a[0] - b[0]).map(([, id]) => id)
    const key = `${trip.direction}|${ids}`
    if (!routes.has(trip.route)) routes.set(trip.route, new Map())
    const patterns = routes.get(trip.route)
    if (!patterns.has(key)) {
      patterns.set(key, { direction: trip.direction, stops: ids, starts: {} })
    }
    const { starts } = patterns.get(key)
    starts[start] = (starts[start] ?? 0) | trip.days
  }

  await readTable(
    zip,
    'stop_times',
    ['trip_id', 'departure_time', 'stop_id', 'stop_sequence'],
    (id, departure, stop, sequence) => {
      if (id !== tripId) {
        finishTrip()
        tripId = id
        trip = trips.get(id)
        stops = []
        // The timetable counts past 24:00, the live feed starts over from 00:00.
        const [hours, minutes] = departure.split(':')
        start = `${String(Number(hours) % 24).padStart(2, '0')}:${minutes}`
      }
      if (trip) stops.push([Number(sequence), stop])
    },
  )
  finishTrip()

  const files = [...routes].map(([route, patterns]) => {
    const sorted = [...patterns.values()].sort(
      (a, b) => Object.keys(b.starts).length - Object.keys(a.starts).length,
    )
    const used = new Set(sorted.flatMap(({ stops }) => stops))
    const names = Object.fromEntries([...used].map((id) => [id, stopNames.get(id) ?? id]))
    return [route, { names, dates, patterns: sorted }]
  })
  return { files, stopNames }
}

const temporary = await mkdtemp(join(tmpdir(), 'gtfs-'))
try {
  let zip = process.argv[2]
  if (!zip) {
    zip = join(temporary, 'hsl.zip')
    const response = await fetch(GTFS_URL)
    if (!response.ok) throw new Error(`${GTFS_URL} answered ${response.status}`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(zip))
  }
  const { files, stopNames } = await buildRoutes(zip)
  if (files.length < MIN_ROUTES) throw new Error(`Only ${files.length} routes in the timetable`)

  await rm(OUTPUT, { recursive: true, force: true })
  await mkdir(OUTPUT, { recursive: true })
  for (const [route, data] of files) {
    await writeFile(join(OUTPUT, `${route}.json`), JSON.stringify(data))
  }
  await writeFile(join(OUTPUT, '_names.json'), JSON.stringify(Object.fromEntries(stopNames)))
  console.log(`Wrote the stops of ${files.length} routes to ${OUTPUT}`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
