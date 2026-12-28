import { expect, test, vi } from 'vitest'
import { loadOutlines } from './outlines.ts'

const pattern = { stops: ['a', 'b'], distances: [0, 3], minutes: [[0, 6]], trips: { '09:22': [[1, 0]] } }
const route = {
  line: '15',
  stops: { a: ['Itäkeskus', 60, 24], b: ['Keilaniemi', 60, 24.03] },
  dates: ['2026-12-28'],
  paths: {
    there: [[60, 24, 0], [60, 24.03, 3]],
    // Along the same street first, and then a block further north.
    back: [[60, 24.03, 0], [60, 24.02, 1], [60.01, 24.01, 2], [60, 24, 3]],
  },
  patterns: [
    { ...pattern, direction: 1, shape: 'there' },
    { ...pattern, direction: 2, shape: 'back' },
  ],
}
const there = [{ lat: 60, lng: 24 }, { lat: 60, lng: 24.03 }]

vi.stubGlobal('fetch', async (url: string) => {
  if (url.includes('_lines')) return Response.json({ 15: [['tram', '2015']], 7: [['tram', 'broken']] })
  return url.includes('2015') ? Response.json(route) : new Response(null, { status: 500 })
})

test('draws a typed line both ways, but a shared street once', async () => {
  const [{ line, mode, paths }] = await loadOutlines(['15'], [])
  expect([line, mode, paths.length]).toEqual(['15', 'tram', 2])
  expect(paths[0]).toEqual(there)
  expect(Math.max(...paths[1].map(({ lng }) => lng))).toBeLessThan(24.0205)
  expect(Math.max(...paths[1].map(({ lat }) => lat))).toBeCloseTo(60.01)
})

test('draws a pick in its direction, also one saved without its routes', async () => {
  const pick = { line: '15', direction: 1, towards: 'Keilaniemi' }
  const outline = { mode: 'tram' as const, destination: 'Keilaniemi', routes: ['2015'] }
  const expected = [{ line: '15', mode: 'tram', paths: [there] }]
  expect(await loadOutlines([], [pick])).toEqual(expected)
  expect(await loadOutlines([], [{ ...pick, outline }])).toEqual(expected)
})

test('leaves out lines that are unknown or fail to load', async () => {
  const outlines = await loadOutlines(['7', '999', '15'], [])
  expect(outlines.map(({ line }) => line)).toEqual(['15'])
})
