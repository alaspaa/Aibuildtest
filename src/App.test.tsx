import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import type LiveMap from './LiveMap.tsx'
import type { RouteData } from './route.ts'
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

afterEach(() => vi.unstubAllGlobals())

test('shows every type and line at first', () => {
  render(<App />)
  expect(mapProps().modes).toEqual(['bus', 'tram', 'metro', 'train', 'ferry'])
  expect(mapProps().lines).toEqual([])
})

test('turns a vehicle type off and on', async () => {
  render(<App />)
  const bus = screen.getByRole('button', { name: 'Bus' })

  await userEvent.click(bus)
  expect(bus).toHaveAttribute('aria-pressed', 'false')
  expect(mapProps().modes).not.toContain('bus')

  await userEvent.click(bus)
  expect(mapProps().modes).toContain('bus')
})

test('passes typed lines to the map', async () => {
  render(<App />)
  await userEvent.type(screen.getByRole('searchbox', { name: 'Lines' }), '7, m1')
  expect(mapProps().lines).toEqual(['7', 'M1'])
})

test('shows the connection, the count and location problems', () => {
  render(<App />)
  expect(screen.getByText('Connecting to HSL…')).toBeInTheDocument()

  act(() => mapProps().onStatus({ connected: true, count: 1, selected: null }))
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

test('lists the stops ahead and drops them as they are passed', async () => {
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
  vi.stubGlobal('fetch', async () => Response.json(route))
  render(<App />)
  select(tram)

  expect(await screen.findByText('Simonkatu')).toBeInTheDocument()
  expect(mapProps().trip?.stops).toHaveLength(3)
  const list = screen.getByRole('list', { name: 'Later stops', hidden: true })
  expect(list).not.toBeVisible()
  await userEvent.click(screen.getByText('Simonkatu'))
  expect(list).toBeVisible()
  expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Hakaniemi09:28',
    'Ilmala09:30',
  ])

  select({ ...tram, nextStop: 'c' })
  expect(screen.queryByText('Simonkatu')).not.toBeInTheDocument()
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)

  act(() => mapProps().onStatus({ connected: true, count: 0, selected: null }))
  expect(mapProps().trip).toBeNull()
})
