type CompassEvent = DeviceOrientationEvent & {
  /** Degrees clockwise from north. Only on iPhones and iPads. */
  webkitCompassHeading?: number
}

/** Which way the top of the screen points, in degrees clockwise from north. */
export function headingOf(event: CompassEvent, screenAngle: number): number | null {
  const { alpha, absolute, webkitCompassHeading } = event
  let heading: number
  if (typeof webkitCompassHeading === 'number') heading = webkitCompassHeading
  // Alpha turns counterclockwise. Without "absolute" it does not start from north.
  else if (absolute && alpha !== null) heading = 360 - alpha
  else return null
  return (((heading + screenAngle) % 360) + 360) % 360
}

/** Reports the phone's direction until the returned function is called. */
export function watchHeading(onHeading: (heading: number) => void): () => void {
  let last: number | null = null
  const listener = (event: Event) => {
    const heading = headingOf(event as CompassEvent, window.screen.orientation?.angle ?? 0)
    if (heading === null) return
    // The sensor reports many times a second, and mostly tiny changes.
    if (last !== null) {
      const change = Math.abs(heading - last)
      if (Math.min(change, 360 - change) < 2) return
    }
    last = heading
    onHeading(heading)
  }
  // Android has a separate event for directions that start from north.
  const type =
    'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation'
  window.addEventListener(type, listener)
  return () => window.removeEventListener(type, listener)
}

/** iPhones ask before they share the direction, and only allow asking during a tap. */
export function askForCompass() {
  const { requestPermission } = (globalThis.DeviceOrientationEvent ?? {}) as {
    requestPermission?: () => Promise<string>
  }
  requestPermission?.().catch(() => {
    // Not during a tap, or refused. The marker then shows no direction.
  })
}
