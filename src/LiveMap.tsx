import { useEffect, useRef } from 'react'
import { AttributionControl, GeolocateControl, Map, setWorkerUrl } from 'maplibre-gl'
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { openFeed } from './feed.ts'
import type { Feed } from './feed.ts'
import { isInside, isShown, MODES, parseVehicle, topicsFor } from './vehicles.ts'
import type { Bounds, Mode, Vehicle } from './vehicles.ts'

setWorkerUrl(workerUrl)

const MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  // Muted, so that the vehicles stand out.
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.6 } }],
}
const HELSINKI: [number, number] = [24.9414, 60.1712]
const REDRAW_MS = 1000
/** How far from a marker's centre a tap still counts, in pixels. */
const TAP_PX = 24
const STALE_MS = 2 * 60 * 1000
const MARKER_PX = 44
const IMAGE_SCALE = 2
const LABEL_ZOOM = 12
/** Degrees. Coarse, to limit how many marker images are kept. */
const HEADING_STEP = 30

export type MapStatus = { connected: boolean; count: number; selected: Vehicle | null }

type Props = {
  modes: readonly Mode[]
  lines: readonly string[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onStatus: (status: MapStatus) => void
  onProblem: (problem: string) => void
}

/**
 * A coloured disc with the line number, and a tip towards the heading when it is known.
 * Everything is in one image, so that vehicles cover each other cleanly where they crowd.
 */
function drawMarker(color: string, line: string, heading: number | null): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = MARKER_PX * IMAGE_SCALE
  const context = canvas.getContext('2d')!
  context.scale(IMAGE_SCALE, IMAGE_SCALE)
  context.translate(MARKER_PX / 2, MARKER_PX / 2)

  context.save()
  context.beginPath()
  if (heading === null) {
    context.arc(0, 0, 14, 0, 2 * Math.PI)
  } else {
    context.rotate((heading * Math.PI) / 180)
    context.arc(0, 0, 14, -Math.PI / 4, (-3 * Math.PI) / 4)
    context.lineTo(0, -20)
    context.closePath()
  }
  context.fillStyle = color
  context.strokeStyle = '#ffffff'
  context.lineWidth = 2
  context.fill()
  context.stroke()
  context.restore()

  context.font = `bold ${line.length > 3 ? 10 : 12}px system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#ffffff'
  context.fillText(line, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** Draws each kind of marker once and returns its name on the map. */
function markerFor(map: Map, vehicle: Vehicle): string {
  const line = map.getZoom() < LABEL_ZOOM ? '' : vehicle.line
  const heading =
    vehicle.heading === null
      ? null
      : (Math.round(vehicle.heading / HEADING_STEP) * HEADING_STEP) % 360
  const name = [vehicle.mode, line, heading].join('|')
  if (!map.hasImage(name)) {
    const { color } = MODES.find(({ id }) => id === vehicle.mode)!
    map.addImage(name, drawMarker(color, line, heading), { pixelRatio: IMAGE_SCALE })
  }
  return name
}

function boundsOf(map: Map): Bounds {
  const bounds = map.getBounds()
  return {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
  }
}

export default function LiveMap({
  modes,
  lines,
  selectedId,
  onSelect,
  onStatus,
  onProblem,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef({ modes, lines, selectedId })
  const refresh = useRef(() => {})

  useEffect(() => {
    const map = new Map({
      container: container.current!,
      style: MAP_STYLE,
      center: HELSINKI,
      zoom: 13,
      minZoom: 8,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(
      new AttributionControl({
        compact: false,
        customAttribution: `Vehicle positions © HSL ${new Date().getFullYear()}`,
      }),
      'bottom-left',
    )
    const locate = new GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 15 },
      trackUserLocation: true,
    })
    locate.on('geolocate', () => onProblem(''))
    locate.on('error', (error) =>
      onProblem(
        error.code === 1
          ? 'Allow location access for this site in your browser to see what is near you.'
          : 'Your location could not be found. Try again in a moment.',
      ),
    )
    map.addControl(locate, 'bottom-right')

    const vehicles = new globalThis.Map<string, Vehicle>()
    let feed: Feed | null = null
    let connected = false

    function draw() {
      const source = map.getSource<GeoJSONSource>('vehicles')
      const now = Date.now()
      const bounds = boundsOf(map)
      const shown: Vehicle[] = []
      let selected: Vehicle | null = null
      let count = 0
      for (const vehicle of vehicles.values()) {
        if (now - vehicle.seenAt > STALE_MS) {
          vehicles.delete(vehicle.id)
        } else if (isShown(vehicle, view.current.modes, view.current.lines)) {
          shown.push(vehicle)
          if (vehicle.id === view.current.selectedId) selected = vehicle
          if (isInside(vehicle, bounds)) count++
        }
      }
      source?.setData({
        type: 'FeatureCollection',
        features: shown.map((vehicle) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [vehicle.lng, vehicle.lat] },
          properties: {
            id: vehicle.id,
            icon: markerFor(map, vehicle),
            selected: vehicle === selected,
          },
        })),
      })
      onStatus({ connected, count, selected })
    }

    function follow() {
      const bounds = boundsOf(map)
      // Vehicles outside the view get no more updates, so they would freeze in place.
      for (const vehicle of vehicles.values()) {
        if (!isInside(vehicle, bounds)) vehicles.delete(vehicle.id)
      }
      feed?.setTopics(topicsFor(bounds, view.current.modes))
      draw()
    }
    refresh.current = follow

    // The feed is closed while the app is in the background, to save data and battery.
    function connectWhenVisible() {
      if (document.hidden) {
        feed?.close()
        feed = null
        connected = false
        vehicles.clear()
      } else if (!feed) {
        feed = openFeed(
          (topic, payload) => {
            const vehicle = parseVehicle(topic, payload, Date.now())
            if (vehicle) vehicles.set(vehicle.id, vehicle)
          },
          (isConnected) => {
            connected = isConnected
            draw()
          },
        )
        follow()
      }
    }

    map.on('load', () => {
      map.addSource('vehicles', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: 'vehicles',
        type: 'symbol',
        source: 'vehicles',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-allow-overlap': true,
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            ['case', ['get', 'selected'], 1, 0.4],
            13,
            ['case', ['get', 'selected'], 1.5, 1],
          ],
          // Keeps the selected vehicle on top.
          'symbol-sort-key': ['case', ['get', 'selected'], 1, 0],
        },
      })
      draw()
    })
    map.on('click', ({ point }) => {
      if (!map.getLayer('vehicles')) return
      const near = map.queryRenderedFeatures(
        [
          [point.x - TAP_PX, point.y - TAP_PX],
          [point.x + TAP_PX, point.y + TAP_PX],
        ],
        { layers: ['vehicles'] },
      )
      let nearest: string | null = null
      let nearestDistance = TAP_PX
      for (const { properties } of near) {
        const vehicle = vehicles.get(properties.id)
        if (!vehicle) continue
        const distance = map.project([vehicle.lng, vehicle.lat]).dist(point)
        if (distance <= nearestDistance) {
          nearest = vehicle.id
          nearestDistance = distance
        }
      }
      onSelect(nearest)
    })
    map.on('moveend', follow)
    map.on('error', ({ error }) => console.warn('Map:', error.message))
    document.addEventListener('visibilitychange', connectWhenVisible)
    connectWhenVisible()
    const timer = setInterval(draw, REDRAW_MS)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', connectWhenVisible)
      feed?.close()
      map.remove()
    }
  }, [onSelect, onStatus, onProblem])

  useEffect(() => {
    view.current = { modes, lines, selectedId }
    refresh.current()
  }, [modes, lines, selectedId])

  return <div ref={container} className="map" />
}
