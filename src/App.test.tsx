import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps, RefObject } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import type LiveMap from './LiveMap.tsx'
import type { MapHandle } from './LiveMap.tsx'
import type { RouteData } from './route.ts'
import type { UserLocation } from './userLocation.ts'
import type { Vehicle } from './vehicles.ts'

type MapProps = ComponentProps<typeof LiveMap>

// The map needs WebGL, which the test browser does not have.
const map = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('./LiveMap.tsx', () => ({
  default: (props: unknown) => {
    map.props = props
    return null
  },
}))
const mapProps = () => map.props as MapProps

const tram: Vehicle = {
  id: '0040/00420',
  mode: 'tram',
  line: '9',
  lat: 60.17,
  lng: 24.94,
  heading: 0,
  destination: 'Ilmala',
  route: '1009',
  direction: 1,
  day: '2026-12-24',
  start: '09:22',
  nextStop: 'b',
  speed: 10,
  delay: 130,
  seenAt: 0,
}

function select(vehicle: Vehicle) {
  act(() => {
    mapProps().onSelect(vehicle.id)
    mapProps().onStatus({ connected: true, count: 1, selected: vehicle })
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

const ALL = ['bus', 'tram', 'metro', 'train', 'ferry']
const locate = (state: UserLocation['state'], place: UserLocation['place'] = null) =>
  act(() => mapProps().onLocation({ state, place }))

const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'Choose vehicles' }))

test('loads no vehicles without a location or a choice, and says what to do', async () => {
  render(<App />)
  expect(mapProps().modes).toEqual([])
  expect(screen.queryByText(/Choose vehicle types/)).not.toBeInTheDocument()

  locate('none')
  expect(mapProps().modes).toEqual([])
  expect(screen.getByText(/Choose vehicle types/)).toBeInTheDocument()

  await openMenu()
  await userEvent.click(screen.getByRole('button', { name: 'Tram' }))
  expect(mapProps().modes).toEqual(['tram'])
  expect(screen.queryByText(/Choose vehicle types/)).not.toBeInTheDocument()
})

test('goes to the user from the button and from the hint', async () => {
  render(<App />)
  const nearMe = vi.fn()
  ;(mapProps().ref as RefObject<MapHandle>).current = { nearMe, findUser: vi.fn() }
  locate('none')

  await userEvent.click(screen.getByRole('button', { name: 'Near me' }))
  await userEvent.click(screen.getByRole('button', { name: /tap here/ }))
  expect(nearMe).toHaveBeenCalledTimes(2)

  locate('searching')
  expect(screen.getByRole('button', { name: 'Finding you…' })).toBeInTheDocument()
})

test('shows every type once there is a location', () => {
  render(<App />)
  locate('here')
  expect(mapProps().modes).toEqual(ALL)
})

test('turns a vehicle type off and on', async () => {
  render(<App />)
  locate('here')
  await openMenu()
  const bus = screen.getByRole('button', { name: 'Bus' })

  await userEvent.click(bus)
  expect(bus).toHaveAttribute('aria-pressed', 'false')
  expect(mapProps().modes).not.toContain('bus')

  await userEvent.click(bus)
  expect(mapProps().modes).toContain('bus')
})

test('shows the selection as pills, and the choices only in the menu', async () => {
  render(<App />)
  act(() => mapProps().onStatus({ connected: true, count: 0, selected: null }))
  expect(screen.queryByRole('group', { name: 'Vehicle types' })).not.toBeInTheDocument()

  await openMenu()
  await userEvent.click(screen.getByRole('button', { name: 'Metro' }))
  await userEvent.click(screen.getByRole('button', { name: 'Tram' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Lines' }), 'm1 7')
  expect(screen.getByRole('searchbox', { name: 'Lines' })).toHaveValue('m1, 7')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  const pills = screen.getByRole('group', { name: 'Shown on the map' })
  expect([...pills.children].map((pill) => pill.textContent)).toEqual(['Tram', 'Metro', 'M1', '7'])

  await userEvent.click(screen.getByRole('button', { name: 'Remove Metro' }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove M1' }))
  expect(mapProps().modes).toEqual(['tram'])
  expect(mapProps().lines).toEqual(['7'])
})

test('closes the menu with a tap beside it', async () => {
  render(<App />)
  await openMenu()
  await userEvent.click(screen.getByRole('heading', { name: 'Show on the map' }))
  await userEvent.click(screen.getByRole('dialog'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('remembers the chosen types, also when there is a location', async () => {
  const { unmount } = render(<App />)
  await openMenu()
  await userEvent.click(screen.getByRole('button', { name: 'Metro' }))
  unmount()

  render(<App />)
  expect(mapProps().modes).toEqual(['metro'])
  locate('here')
  expect(mapProps().modes).toEqual(['metro'])
})

test('forgets the choice when every type was turned off', async () => {
  const { unmount } = render(<App />)
  await openMenu()
  await userEvent.click(screen.getByRole('button', { name: 'Metro' }))
  await userEvent.click(screen.getByRole('button', { name: 'Metro' }))
  locate('here')
  expect(mapProps().modes).toEqual([])
  unmount()

  render(<App />)
  locate('here')
  expect(mapProps().modes).toEqual(ALL)
})

test('passes typed lines to the map', async () => {
  render(<App />)
  await openMenu()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Lines' }), '7, m1')
  expect(mapProps().lines).toEqual(['7', 'M1'])
  // A line is a choice too, so its vehicles are loaded.
  expect(mapProps().modes).toEqual(ALL)
})

test('remembers typed lines, until they are cleared', async () => {
  const first = render(<App />)
  await openMenu()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Lines' }), '7, 550')
  first.unmount()

  const second = render(<App />)
  await openMenu()
  expect(screen.getByRole('searchbox', { name: 'Lines' })).toHaveValue('7, 550')
  expect(mapProps().lines).toEqual(['7', '550'])
  await userEvent.clear(screen.getByRole('searchbox', { name: 'Lines' }))
  second.unmount()

  render(<App />)
  expect(mapProps().lines).toEqual([])
})

test('remembers picked lines with their directions', () => {
  const picks = [{ line: 'M2', direction: 2, towards: 'West' }]
  localStorage.setItem('picked-lines', JSON.stringify([...picks, { line: 'M1' }, null]))
  render(<App />)
  expect(mapProps().picks).toEqual(picks)
  expect(mapProps().modes).toEqual(ALL)
  expect(screen.getByRole('button', { name: 'Remove M2 towards West' })).toBeInTheDocument()
})

test('shows one pill for a line that was picked in both directions', async () => {
  const west = { line: 'M2', direction: 2, towards: 'West' }
  const east = { line: 'M2', direction: 1, towards: 'East' }
  const other = { line: 'M1', direction: 1, towards: 'East' }
  localStorage.setItem('picked-lines', JSON.stringify([west, other, east]))
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'Remove M2' }))
  expect(mapProps().picks).toEqual([other])
})

test('shows the connection, the count and location problems', () => {
  render(<App />)
  const pills = screen.getByRole('group', { name: 'Shown on the map' })
  expect(pills).toHaveTextContent('Connecting to HSL…')

  act(() => mapProps().onStatus({ connected: true, count: 1, selected: null }))
  expect(pills).toBeEmptyDOMElement()
  expect(screen.getByText('1 vehicle in view')).toBeInTheDocument()

  act(() => mapProps().onProblem('No location'))
  expect(screen.getByRole('alert')).toHaveTextContent('No location')
})

test('shows the tapped vehicle and closes its card', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  render(<App />)
  select(tram)
  expect(mapProps().selectedId).toBe(tram.id)
  const card = screen.getByRole('region', { name: 'Selected vehicle' })
  expect(card).toHaveTextContent('Ilmala')
  expect(card).toHaveTextContent('Tram · 2 min late · 36 km/h')
  expect(await within(card).findByText('Stops could not be loaded')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(mapProps().selectedId).toBeNull()
})

const route: RouteData = {
  stops: {
    a: ['Kamppi', 60.17, 24.93],
    b: ['Simonkatu', 60.17, 24.94],
    c: ['Hakaniemi', 60.17, 24.95],
    d: ['Ilmala', 60.17, 24.96],
  },
  dates: ['2026-12-24'],
  paths: { way: [[60.17, 24.93, 0], [60.17, 24.96, 3]] },
  patterns: [
    {
      direction: 1,
      stops: ['a', 'b', 'c', 'd'],
      distances: [0, 1, 2, 3],
      shape: 'way',
      minutes: [[0, 2, 4, 6]],
      trips: { '09:22': [[1, 0]] },
    },
  ],
}

test('lists the stops ahead and drops them as they are passed', async () => {
  vi.stubGlobal('fetch', async () => Response.json(route))
  render(<App />)
  select(tram)

  expect(await screen.findByText('Simonkatu', { selector: 'b' })).toBeInTheDocument()
  expect(mapProps().trip?.stops).toHaveLength(3)
  const list = screen.getByRole('list', { name: 'Upcoming stops', hidden: true })
  expect(list).not.toBeVisible()
  await userEvent.click(screen.getByText('Simonkatu', { selector: 'b' }))
  expect(list).toBeVisible()
  expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Simonkatu09:26',
    'Hakaniemi09:28',
    'Ilmala09:30',
  ])

  select({ ...tram, nextStop: 'c' })
  expect(screen.queryByText('Simonkatu')).not.toBeInTheDocument()
  expect(within(list).getAllByRole('listitem')).toHaveLength(2)

  act(() => mapProps().onStatus({ connected: true, count: 0, selected: null }))
  expect(mapProps().trip).toBeNull()
})

test('lists the lines of a tapped stop, and a tap filters by them', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T09:20:00+02:00'))
  vi.stubGlobal('fetch', async () => Response.json({ ...route, line: '9' }))
  render(<App />)
  act(() =>
    mapProps().onSelectStop({
      id: 'b',
      name: 'Simonkatu',
      lat: 60.17,
      lng: 24.94,
      mode: 'tram',
      routes: ['1019'],
      parts: [{ id: 'b', lat: 60.17, lng: 24.94 }],
    }),
  )
  expect(mapProps().selectedStop?.id).toBe('b')
  const card = screen.getByRole('region', { name: 'Selected stop' })
  expect(card).toHaveTextContent('Simonkatu')

  const line = await within(card).findByRole('button', { name: /^9 ?Ilmala/ })
  await userEvent.click(line)
  expect(mapProps().picks).toMatchObject([{ line: '9', direction: 1, towards: 'Ilmala' }])
  const [from, to] = route.paths.way.map(([lat, lng]) => ({ lat, lng }))
  await waitFor(() =>
    expect(mapProps().outlines).toEqual([{ line: '9', mode: 'tram', paths: [[from, to]] }]),
  )
  expect(line).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(line)
  expect(mapProps().picks).toEqual([])
  await waitFor(() => expect(mapProps().outlines).toEqual([]))

  await userEvent.click(line)
  await userEvent.click(screen.getByRole('button', { name: 'Remove 9 towards Ilmala' }))
  expect(line).toHaveAttribute('aria-pressed', 'false')

  // A typed line is on in both directions, so a tap turns it off.
  await openMenu()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Lines' }), '9')
  await userEvent.click(line)
  expect(mapProps().lines).toEqual([])
  expect(mapProps().picks).toEqual([])

  await userEvent.click(within(card).getByRole('button', { name: 'Close' }))
  expect(mapProps().selectedStop).toBeNull()
})

test('switches the direction at a combined stop, and marks that side of the street', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T09:20:00+02:00'))
  const [there] = route.patterns
  const back = { ...there, direction: 2, stops: ['d', 'x', 'a'] }
  const stops = { ...route.stops, x: ['Simonkatu', 60.1702, 24.94] }
  vi.stubGlobal('fetch', async () =>
    Response.json({ ...route, line: '9', stops, patterns: [there, back] }),
  )
  render(<App />)
  const parts = [
    { id: 'b', lat: 60.17, lng: 24.94 },
    { id: 'x', lat: 60.1702, lng: 24.94 },
  ]
  const stop = { id: 'b', name: 'Simonkatu', lat: 60.1701, lng: 24.94, mode: 'tram' as const }
  act(() => mapProps().onSelectStop({ ...stop, routes: ['1020'], parts }))

  const switcher = await screen.findByRole('group', { name: 'Direction' })
  const list = screen.getByRole('list', { name: 'Lines from this stop' })
  expect(list).toHaveTextContent('Kamppi')
  await waitFor(() => expect(mapProps().selectedStop?.lat).toBe(60.1702))

  await userEvent.click(within(switcher).getByRole('button', { name: 'Ilmala' }))
  expect(list).toHaveTextContent('Ilmala')
  await waitFor(() => expect(mapProps().selectedStop?.lat).toBe(60.17))
})

test('says so when the lines of a stop could not be loaded', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  render(<App />)
  const stop = { id: 'b', name: 'Simonkatu', lat: 60.17, lng: 24.94, mode: 'tram' as const }
  act(() => mapProps().onSelectStop({ ...stop, routes: ['1010'], parts: [stop] }))
  expect(await screen.findByText('Lines could not be loaded')).toBeInTheDocument()
})

test('gives the walking time to a picked stop', async () => {
  vi.stubGlobal('fetch', async () => Response.json(route))
  render(<App />)
  const findUser = vi.fn()
  ;(mapProps().ref as RefObject<MapHandle>).current = { nearMe: vi.fn(), findUser }
  select(tram)
  await userEvent.click(await screen.findByText('Simonkatu', { selector: 'b' }))
  const stop = screen.getByRole('button', { name: /Hakaniemi/ })
  await userEvent.click(stop)
  expect(mapProps().pickedStopId).toBe('c')

  await userEvent.click(screen.getByRole('button', { name: /Use my location/ }))
  expect(findUser).toHaveBeenCalled()
  locate('here', { lat: 60.17, lng: 24.94 })
  expect(screen.getByText('About 9 min walk, 700 m')).toBeInTheDocument()

  await userEvent.click(stop)
  expect(screen.queryByText(/min walk/)).not.toBeInTheDocument()

  await userEvent.click(stop)
  act(() => mapProps().onSelect('another'))
  expect(mapProps().pickedStopId).toBeNull()
})

test('keeps showing lines when every type is off, also on the next visit', async () => {
  localStorage.setItem('lines', '15')
  localStorage.setItem('vehicle-types', '["tram"]')
  const { unmount } = render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'Remove Tram' }))
  locate('none')
  expect(screen.queryByText(/Choose vehicle types/)).not.toBeInTheDocument()
  unmount()

  render(<App />)
  locate('here')
  expect(mapProps().modes).toEqual([])
  expect(mapProps().lines).toEqual(['15'])
})

test('adds the line of the tapped vehicle to the filter, in its direction', async () => {
  vi.stubGlobal('fetch', async () => Response.json(route))
  render(<App />)
  select(tram)
  await screen.findByText('Simonkatu', { selector: 'b' })

  const line = screen.getByRole('button', { name: 'Show only line 9' })
  await userEvent.click(line)
  expect(line).toHaveAttribute('aria-pressed', 'true')
  const outline = { mode: 'tram', destination: 'Ilmala', routes: ['1009'] }
  expect(mapProps().picks).toEqual([{ line: '9', direction: 1, towards: 'Ilmala', outline }])
  expect(screen.getByRole('button', { name: 'Remove 9 towards Ilmala' })).toBeInTheDocument()

  await userEvent.click(line)
  expect(mapProps().picks).toEqual([])
})

test('shows the schedule of a line at a stop, and goes back', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T09:20:00+02:00'))
  vi.stubGlobal('fetch', async () => Response.json({ ...route, line: '9' }))
  render(<App />)
  const stop = { id: 'b', name: 'Simonkatu', lat: 60.17, lng: 24.94, mode: 'tram' as const }
  act(() => mapProps().onSelectStop({ ...stop, routes: ['1021'], parts: [stop] }))
  await userEvent.click(await screen.findByRole('button', { name: 'Schedule of 9 to Ilmala' }))

  const card = screen.getByRole('region', { name: 'Selected stop' })
  expect(within(card).getByRole('table', { name: 'Thu 24 Dec, Simonkatu' })).toHaveTextContent(/^09\d\d/)
  expect(mapProps().picks).toEqual([])

  await userEvent.click(within(card).getByRole('button', { name: 'All lines' }))
  expect(within(card).getByRole('list', { name: 'Lines from this stop' })).toBeInTheDocument()
})
