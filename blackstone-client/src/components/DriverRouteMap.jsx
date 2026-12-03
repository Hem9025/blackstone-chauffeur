import { useEffect, useState } from 'react'
import { GoogleMap, DirectionsRenderer, useJsApiLoader } from '@react-google-maps/api'

const LIBRARIES = ['places']
const HAS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)

// Route preview for a driver's job (phone app): pickup -> drop-off with
// distance and time. Works from the typed addresses, so it needs no stored
// coordinates. Turn-by-turn driving still happens in Google Maps (Directions button).
function MapInner({ pickup, dropoff }) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: LIBRARIES,
  })
  const [directions, setDirections] = useState(null)
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isLoaded || !pickup || !dropoff || !window.google) return
    new window.google.maps.DirectionsService().route(
      { origin: pickup, destination: dropoff, travelMode: window.google.maps.TravelMode.DRIVING },
      (result, status) => {
        if (status === 'OK' && result) {
          setDirections(result)
          const leg = result.routes[0]?.legs?.[0]
          if (leg) setInfo({ km: Math.round((leg.distance?.value || 0) / 100) / 10, min: Math.round((leg.duration?.value || 0) / 60) })
        } else {
          setError('Could not show the route on the map.')
        }
      },
    )
  }, [isLoaded, pickup, dropoff])

  if (!isLoaded) return <div className="flex h-48 items-center justify-center rounded-xl bg-black/5 text-sm text-black/40">Loading map…</div>
  return (
    <div>
      <GoogleMap
        mapContainerStyle={{ width: '100%', height: '220px', borderRadius: '12px' }}
        center={{ lat: -36.8485, lng: 174.7633 }}
        zoom={10}
        options={{ disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy' }}
      >
        {directions && <DirectionsRenderer directions={directions} options={{ suppressMarkers: false }} />}
      </GoogleMap>
      {info && (
        <p className="mt-2 text-center text-sm text-black/60">
          {info.km} km · about {info.min} min
        </p>
      )}
      {error && <p className="mt-2 text-center text-xs text-red-500">{error}</p>}
    </div>
  )
}

export default function DriverRouteMap(props) {
  if (!HAS_KEY || !props.pickup || !props.dropoff) return null
  return <MapInner {...props} />
}
