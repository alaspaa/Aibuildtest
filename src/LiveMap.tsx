import { useEffect, useImperativeHandle, useRef } from 'react'
import type { Ref } from 'react'
import { AttributionControl, Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import type { ExpressionSpecification, GeoJSONSource, StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { openFeed } from './feed.ts'
import type { Feed } from './feed.ts'
import { loadStops } from './route.ts'
import type { TripAhead } from './route.ts'
import type { MapStop } from './stops.ts'
import { trackUser } from './userLocation.ts'
import type { Outline } from './useOutlines.ts'
import type { UserLocation } from './userLocation.ts'
import { isInside, isShown, MODES, parseVehicle, topicsFor, vehicleTopic } from './vehicles.ts'
import type { Bounds, LinePick, Mode, Vehicle } from './vehicles.ts'
import { isInHslArea, loadView, placeIfAllowed, saveView } from './view.ts'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
/** Used when the background can't be loaded, so that the vehicles still show. */
const PLAIN_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0ede6' } }],
}
const REDRAW_MS = 1000
const TURN_REDRAW_MS = 100
/** How far from a marker's centre a tap still counts, in pixels. */
const TAP_PX = 24
/** What a stop's card takes of the map's right side, in pixels. index.css has its size. */
const STOP_CARD_PX = 236
/**
 * A tap this close is on the vehicle itself, even when a stop is closer. Small, because
 * vehicles often stand at stops, and a tap beside their middle should still reach the stop.
 */
const ON_VEHICLE_PX = 8
const STOP_COLOR = [
  'match',
  ['get', 'mode'],
  ...MODES.flatMap(({ id, color }) => [id, color]),
  '#000000',
] as unknown as ExpressionSpecification
const STALE_MS = 2 * 60 * 1000
const MARKER_PX = 44
const IMAGE_SCALE = 2
const LABEL_ZOOM = 12
/** From here on, all stops of the chosen types show. Further out they would cover the map. */
const STOPS_ZOOM = 13.5
const STOP_NAMES_ZOOM = 15.5
/** Degrees. Coarse, to limit how many marker images are kept. */
const HEADING_STEP = 30

export type MapStatus = { connected: boolean; count: number; selected: Vehicle | null }

export type MapHandle = {
  /** Moves the map to the user. */
  nearMe: () => void
  /** Finds the user without moving the map. */
  findUser: () => void
}

type Props = {
  ref: Ref<MapHandle>
  modes: readonly Mode[]
  lines: readonly string[]
  picks: readonly LinePick[]
  /** The routes of the picked lines, drawn faintly. */
  outlines: readonly Outline[]
  selectedId: string | null
  /** The rest of the selected vehicle's trip, drawn on the map. */
  trip: TripAhead | null
  pickedStopId: string | null
  /** The dot that is selected, and where exactly: one side of the street or the whole station. */
  selectedStop: { id: string; mode: Mode; lat: number; lng: number } | null
  onSelect: (id: string | null) => void
  onSelectStop: (stop: MapStop | null) => void
  onStatus: (status: MapStatus) => void
  onLocation: (location: UserLocation) => void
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
      : (Math.round((vehicle.heading - map.getBearing() + 360) / HEADING_STEP) * HEADING_STEP) % 360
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
  ref,
  modes,
  lines,
  picks,
  outlines,
  selectedId,
  trip,
  pickedStopId,
  selectedStop,
  onSelect,
  onSelectStop,
  onStatus,
  onLocation,
  onProblem,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef({ modes, lines, picks, selectedId, selectedStop })
  const refresh = useRef(() => {})
  const tripRef = useRef({ trip, pickedStopId })
  const refreshTrip = useRef(() => {})
  const outlinesRef = useRef({ outlines, modes })
  const refreshOutlines = useRef(() => {})
  const userRef = useRef<ReturnType<typeof trackUser> | null>(null)
  useImperativeHandle(
    ref,
    () => ({
      nearMe: () => userRef.current?.nearMe(),
      findUser: () => userRef.current?.find(),
    }),
    [],
  )

  useEffect(() => {
    const { zoom, ...center } = loadView()
    const map = new Map({
      container: container.current!,
      style: MAP_STYLE,
      center,
      zoom,
      minZoom: 8,
      attributionControl: false,
      pitchWithRotate: false,
    })
    map.addControl(
      new AttributionControl({
        compact: false,
        customAttribution: `Vehicles © HSL ${new Date().getFullYear()}`,
      }),
      'bottom-left',
    )
    // The compass shows only while the map is turned. A tap on it puts north back up.
    map.addControl(new NavigationControl({ showZoom: false }), 'bottom-right')
    map.on('dragstart', () => onProblem(''))

    const user = trackUser(map, { onLocation, onProblem })
    userRef.current = user

    // Opens at the user's place, unless they have started using the map by then.
    let removed = false
    let inUse = false
    const markInUse = () => {
      inUse = true
    }
    map.getCanvasContainer().addEventListener('pointerdown', markInUse, { once: true })
    placeIfAllowed().then((place) => {
      if (removed) return
      if (!place) onLocation({ state: 'none', place })
      else if (!isInHslArea(place)) onLocation({ state: 'elsewhere', place })
      else if (inUse) user.start()
      else user.nearMe()
    })

    const vehicles = new globalThis.Map<string, Vehicle>()
    let feed: Feed | null = null
    let connected = false
    let stopsLoaded = false
    const mapStops = new globalThis.Map<string, MapStop>()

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
        } else if (isShown(vehicle, view.current.modes, view.current.lines, view.current.picks)) {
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
            // While one vehicle is selected, the others step back behind its route.
            faded: selected !== null && vehicle !== selected,
          },
        })),
      })
      onStatus({ connected, count, selected })
    }

    function drawTrip() {
      const { stops, path } = tripRef.current.trip ?? { stops: [], path: [] }
      const mode = MODES.find(({ id }) => id === vehicles.get(view.current.selectedId ?? '')?.mode)
      const color = mode?.color ?? '#000000'
      map.getSource<GeoJSONSource>('path')?.setData({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: path.map(({ lat, lng }) => [lng, lat]) },
        properties: { color },
      })
      map.getSource<GeoJSONSource>('stops')?.setData({
        type: 'FeatureCollection',
        features: stops.map(({ id, lat, lng }, index) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          properties: {
            color,
            large: index === 0 || id === tripRef.current.pickedStopId,
            picked: id === tripRef.current.pickedStopId,
          },
        })),
      })
    }
    refreshTrip.current = drawTrip

    function drawOutlines() {
      const { outlines, modes } = outlinesRef.current
      map.getSource<GeoJSONSource>('outlines')?.setData({
        type: 'FeatureCollection',
        features: outlines
          .filter(({ mode }) => modes.includes(mode))
          .map(({ line, mode, path }) => ({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: path.map(({ lat, lng }) => [lng, lat]) },
            properties: { line, mode },
          })),
      })
    }
    refreshOutlines.current = drawOutlines

    function showStops() {
      const { modes, selectedId, selectedStop } = view.current
      if (!map.getLayer('all-stops')) return
      map.getSource<GeoJSONSource>('selected-stop')?.setData({
        type: 'FeatureCollection',
        features: selectedStop
          ? [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [selectedStop.lng, selectedStop.lat] },
                properties: { mode: selectedStop.mode },
              },
            ]
          : [],
      })
      // A selected vehicle's own stops stand out better without the others.
      const shown = selectedId ? [] : [...modes]
      for (const layer of ['all-stops', 'stop-names']) {
        if (!map.getLayer(layer)) continue
        const isShownType: ExpressionSpecification = ['in', ['get', 'mode'], ['literal', shown]]
        const isSelected: ExpressionSpecification = ['==', ['get', 'id'], selectedStop?.id ?? '']
        // The selected dot is drawn by itself, but keeps its name.
        map.setFilter(
          layer,
          layer === 'all-stops' ? ['all', isShownType, ['!', isSelected]] : isShownType,
        )
      }
      if (stopsLoaded || modes.length === 0 || map.getZoom() < STOPS_ZOOM) return
      stopsLoaded = true
      loadStops()
        .then((stops) => {
          if (removed) return
          for (const stop of stops) mapStops.set(stop.id, stop)
          map.getSource<GeoJSONSource>('all-stops')?.setData({
            type: 'FeatureCollection',
            features: stops.map(({ id, name, lat, lng, mode }) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [lng, lat] },
              properties: { id, name, mode },
            })),
          })
          // The background marks bus stops too, but not all of them and in other places.
          for (const id of map.getLayersOrder()) {
            const filter = map.getFilter(id)
            if (!id.startsWith('poi_') || !filter) continue
            const notBus: ExpressionSpecification = ['!=', ['get', 'class'], 'bus']
            map.setFilter(id, ['all', filter as ExpressionSpecification, notBus])
          }
        })
        // Tries again when the map next moves.
        .catch(() => {
          stopsLoaded = false
        })
    }

    function follow() {
      const bounds = boundsOf(map)
      const { modes, selectedId } = view.current
      // Vehicles outside the view get no more updates, so they would freeze in place.
      // Only the selected one is followed everywhere.
      for (const vehicle of vehicles.values()) {
        if (vehicle.id !== selectedId && !isInside(vehicle, bounds)) vehicles.delete(vehicle.id)
      }
      const topics = topicsFor(bounds, modes)
      feed?.setTopics(selectedId ? [...topics, vehicleTopic(selectedId)] : topics)
      draw()
      showStops()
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

    let hasStyle = false
    map.on('style.load', () => {
      hasStyle = true
      for (const source of [
        'outlines',
        'all-stops',
        'selected-stop',
        'path',
        'stops',
        'vehicles',
      ]) {
        map.addSource(source, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        })
      }
      // Where lines share a street, their colours add up.
      map.addLayer({
        id: 'outlines',
        type: 'line',
        source: 'outlines',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': STOP_COLOR,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 6],
          'line-opacity': 0.28,
        },
      })
      map.addLayer({
        id: 'all-stops',
        type: 'circle',
        source: 'all-stops',
        minzoom: STOPS_ZOOM,
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], STOPS_ZOOM, 2.5, 16, 6],
          'circle-opacity': 0.7,
          'circle-stroke-color': STOP_COLOR,
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], STOPS_ZOOM, 1.25, 16, 2.5],
          'circle-stroke-opacity': 0.6,
        },
      })
      map.addLayer({
        id: 'selected-stop',
        type: 'circle',
        source: 'selected-stop',
        paint: {
          'circle-color': STOP_COLOR,
          'circle-radius': 8,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      })
      // The plain background comes without letters.
      if (map.getStyle().glyphs) {
        // Tells lines of the same type apart.
        map.addLayer({
          id: 'outline-names',
          type: 'symbol',
          source: 'outlines',
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 160,
            'text-field': ['get', 'line'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-rotation-alignment': 'viewport',
          },
          paint: { 'text-color': STOP_COLOR, 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
        })
        map.addLayer({
          id: 'stop-names',
          type: 'symbol',
          source: 'all-stops',
          minzoom: STOP_NAMES_ZOOM,
          layout: {
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Italic'],
            'text-size': 12,
            'text-max-width': 9,
            'text-anchor': 'left',
            'text-offset': [0.9, 0],
          },
          paint: { 'text-color': '#4b5a66', 'text-halo-color': '#ffffff', 'text-halo-width': 1 },
        })
      }
      // The white edge keeps the line apart from the roads below it.
      for (const [id, color, width] of [
        ['path-edge', '#ffffff', 9],
        ['path', ['get', 'color'], 5],
      ] as const) {
        map.addLayer({
          id,
          type: 'line',
          source: 'path',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': color as string, 'line-width': width },
        })
      }
      map.addLayer({
        id: 'stops',
        type: 'circle',
        source: 'stops',
        paint: {
          // The picked stop is filled in the other way around.
          'circle-color': ['case', ['get', 'picked'], ['get', 'color'], '#ffffff'],
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            ['case', ['get', 'large'], 4, 1.5],
            13,
            ['case', ['get', 'large'], 7, 4],
          ],
          'circle-stroke-color': ['case', ['get', 'picked'], '#ffffff', ['get', 'color']],
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 13, 2.5],
        },
      })
      map.addLayer({
        id: 'vehicles',
        type: 'symbol',
        source: 'vehicles',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-allow-overlap': true,
          // Otherwise the map's own labels would come and go as vehicles pass them.
          'icon-ignore-placement': true,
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
        paint: { 'icon-opacity': ['case', ['get', 'faded'], 0.4, 1] },
      })
      draw()
      drawTrip()
      drawOutlines()
      showStops()
    })
    map.on('click', ({ point }) => {
      if (!map.getLayer('vehicles')) return
      /** The closest drawn vehicle or stop to the tap. */
      function nearest<Item extends { lat: number; lng: number }>(
        layer: string,
        items: globalThis.Map<string, Item>,
      ) {
        let found: { item: Item; distance: number } | null = null
        const area: [[number, number], [number, number]] = [
          [point.x - TAP_PX, point.y - TAP_PX],
          [point.x + TAP_PX, point.y + TAP_PX],
        ]
        for (const { properties } of map.queryRenderedFeatures(area, { layers: [layer] })) {
          const item = items.get(properties.id)
          if (!item) continue
          const distance = map.project([item.lng, item.lat]).dist(point)
          if (distance <= (found?.distance ?? TAP_PX)) found = { item, distance }
        }
        return found
      }
      const vehicle = nearest('vehicles', vehicles)
      const stop = nearest('all-stops', mapStops)
      const onVehicle =
        vehicle && (!stop || vehicle.distance <= Math.max(ON_VEHICLE_PX, stop.distance))
      onSelect(onVehicle ? vehicle.item.id : null)
      onSelectStop(!onVehicle && stop ? stop.item : null)
      // Brings a stop out from under its card.
      const { clientWidth, clientHeight } = map.getContainer()
      const covered = point.x > clientWidth - STOP_CARD_PX - TAP_PX && point.y > clientHeight / 4
      if (!onVehicle && stop && covered) {
        map.easeTo({
          center: [stop.item.lng, stop.item.lat],
          offset: [-STOP_CARD_PX / 2, 0],
        })
      }
    })
    map.on('moveend', follow)
    // The vehicles' tips are part of their images, so they are redrawn as the map turns.
    let lastTurn = 0
    map.on('rotate', () => {
      container.current?.classList.toggle('turned', map.getBearing() !== 0)
      if (performance.now() - lastTurn < TURN_REDRAW_MS) return
      lastTurn = performance.now()
      draw()
    })
    map.on('moveend', () => {
      const { lat, lng } = map.getCenter()
      saveView({ lat, lng, zoom: map.getZoom() })
    })
    map.on('error', ({ error }) => {
      console.warn('Map:', error.message)
      if (hasStyle) return
      hasStyle = true
      map.setStyle(PLAIN_STYLE)
      onProblem('The background map could not be loaded. Vehicles still show.')
    })
    document.addEventListener('visibilitychange', connectWhenVisible)
    connectWhenVisible()
    const timer = setInterval(draw, REDRAW_MS)

    return () => {
      removed = true
      user.stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', connectWhenVisible)
      feed?.close()
      map.remove()
    }
  }, [onSelect, onSelectStop, onStatus, onLocation, onProblem])

  useEffect(() => {
    view.current = { modes, lines, picks, selectedId, selectedStop }
    refresh.current()
  }, [modes, lines, picks, selectedId, selectedStop])

  useEffect(() => {
    tripRef.current = { trip, pickedStopId }
    refreshTrip.current()
  }, [trip, pickedStopId])

  useEffect(() => {
    outlinesRef.current = { outlines, modes }
    refreshOutlines.current()
  }, [outlines, modes])

  return <div ref={container} className="map" />
}
