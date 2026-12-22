import { useEffect, useState } from 'react'

/**
 * Map-less route calculator for admin bookings: works out the driving
 * distance and time between pickup and drop-off (via any stops) and shows
 * just those two numbers. Reports them to the parent for fare estimating.
 * Uses coordinates when the address came from autocomplete, otherwise the
 * typed address text.
 */
export default function RouteInfo({ isLoaded, origin, destination, waypoints, onRouteCalculated, hidden = false }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')

  const place = (p) => (p && p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : p?.address || '')
  const stops = (waypoints || []).map(place).filter(Boolean)
  const key = JSON.stringify([place(origin), place(destination), stops])

  useEffect(() => {
    const o = place(origin)
    const d = place(destination)
    if (!isLoaded || !o || !d || !window.google) {
      setInfo(null)
      setError('')
      onRouteCalculated?.(null)
      return
    }
    new window.google.maps.DirectionsService().route(
      {
        origin: o,
        destination: d,
        waypoints: stops.map((location) => ({ location, stopover: true })),
        travelMode: window.google.maps.TravelMode.DRIVING,
      },
      (result, status) => {
        const legs = status === 'OK' ? result?.routes?.[0]?.legs || [] : []
        if (!legs.length) {
          setInfo(null)
          setError('Could not calculate distance for these locations.')
          onRouteCalculated?.(null)
          return
        }
        const metres = legs.reduce((s, l) => s + (l.distance?.value || 0), 0)
        const seconds = legs.reduce((s, l) => s + (l.duration?.value || 0), 0)
        const r = { distanceKm: Math.round(metres / 100) / 10, durationMin: Math.round(seconds / 60) }
        setInfo(r)
        setError('')
        onRouteCalculated?.(r)
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, key])

  if (hidden) return null
  if (error) return <div className="border border-black/10 bg-white p-5 text-sm text-red-500">{error}</div>
  if (!info) return null
  return (
    <div className="border border-black/10 bg-white p-5 text-sm text-black/70">
      Distance: {info.distanceKm} km · Time: ~{info.durationMin} min
    </div>
  )
}
