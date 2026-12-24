import { useEffect, useMemo, useState } from 'react'
import { loadRoute, tripAhead } from './route.ts'
import type { RouteData, TripAhead } from './route.ts'
import type { Vehicle } from './vehicles.ts'

/** The rest of a vehicle's trip: null while it loads, or "failed". */
export function useTripAhead(vehicle: Vehicle | null): TripAhead | 'failed' | null {
  const id = vehicle?.route
  const [result, setResult] = useState<{ id: string; route: RouteData | null } | null>(null)

  useEffect(() => {
    if (id === undefined) return
    let current = true
    loadRoute(id).then(
      (route) => current && setResult({ id, route }),
      () => current && setResult({ id, route: null }),
    )
    return () => {
      current = false
    }
  }, [id])

  return useMemo(() => {
    if (!vehicle || result?.id !== vehicle.route) return null
    return result.route ? tripAhead(result.route, vehicle) : 'failed'
  }, [vehicle, result])
}
