import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { expect, test, vi } from 'vitest'
import App from './App.tsx'
import type LiveMap from './LiveMap.tsx'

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
  render(<App />)
  const tram = {
    id: '0040/00420',
    mode: 'tram' as const,
    line: '9',
    lat: 60.17,
    lng: 24.94,
    heading: 0,
    destination: 'Ilmala',
    speed: 10,
    delay: 130,
    seenAt: 0,
  }
  act(() => {
    mapProps().onSelect(tram.id)
    mapProps().onStatus({ connected: true, count: 1, selected: tram })
  })
  expect(mapProps().selectedId).toBe(tram.id)
  const card = screen.getByRole('region', { name: 'Selected vehicle' })
  expect(card).toHaveTextContent('Ilmala')
  expect(card).toHaveTextContent('Tram · 2 min late · 36 km/h')

  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(mapProps().selectedId).toBeNull()
})
