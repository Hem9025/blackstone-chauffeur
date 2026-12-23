import { useEffect, useState } from 'react'
import { useJsApiLoader } from '@react-google-maps/api'
import { Download, Wand2, AlertTriangle, Plus, X } from 'lucide-react'
import Button from './Button'
import PlacesAutocompleteInput from './PlacesAutocompleteInput'
import RouteInfo from './RouteInfo'
import { bookings as bookingsApi } from '../utils/api'
import { formatCurrency } from '../utils/helpers'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
// Note: unlike the customer-facing Booking.jsx, admin-created bookings have
// no minimum-advance-days restriction — staff can book last-minute or
// same-day rides on a client's behalf. bookingRules.js is intentionally not
// used here.

const GOOGLE_MAPS_LIBRARIES = ['places']
const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)

// Flat, one-time toggle add-ons — mirrors Booking.jsx and db/schema.sql.
const ADD_ONS = [
  { id: 'Extra Wait Time', name: 'Extra Wait Time', price: 20 },
  { id: 'VIP Airport Pickup', name: 'VIP Airport Pickup', price: 30 },
]

// Quantity-based add-ons, priced per unit rather than a flat toggle.
const CHILD_SEAT_MAX = 2
const STOPS_MAX = 5

const RECEIVED_VIA = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'email', label: 'Email' },
  { id: 'sms', label: 'SMS' },
  { id: 'manual', label: 'Manual' },
]

function AdminNewBookingWithMapsLoader({ onCreated }) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: GOOGLE_MAPS_LIBRARIES,
  })
  return <AdminNewBookingForm mapsLoaded={isLoaded} onCreated={onCreated} />
}

export default function AdminNewBookingTab({ onCreated }) {
  return HAS_MAPS_KEY ? (
    <AdminNewBookingWithMapsLoader onCreated={onCreated} />
  ) : (
    <AdminNewBookingForm mapsLoaded={false} onCreated={onCreated} />
  )
}

function AdminNewBookingForm({ mapsLoaded, onCreated }) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const isAdmin = user?.role === 'admin' || user?.role === 'second_admin'

  // Admin/second_admin only — a provider hitting this same form always
  // owns their own bookings, so these two never apply to them.
  const [providerList, setProviderList] = useState([])
  const [driverList, setDriverList] = useState([])
  const [providerId, setProviderId] = useState('')
  const [driverId, setDriverId] = useState('')
  const [driverPrice, setDriverPrice] = useState('')
  const [providerPrice, setProviderPrice] = useState('')
  const [receivedVia, setReceivedVia] = useState('manual')

  const [whatsappText, setWhatsappText] = useState('')
  const [parsing, setParsing] = useState(false)
  const [parseWarnings, setParseWarnings] = useState([])
  const [parsed, setParsed] = useState(false)

  const [passengerName, setPassengerName] = useState('')
  const [passengerPhone, setPassengerPhone] = useState('')
  const [passengerEmail, setPassengerEmail] = useState('')
  const [pickup, setPickup] = useState({ address: '', lat: null, lng: null })
  const [dropoff, setDropoff] = useState({ address: '', lat: null, lng: null })
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [flightNumber, setFlightNumber] = useState('')
  // Each stop is { address, lat, lng } — same shape as pickup/dropoff — so
  // it can be routed as a Directions waypoint once resolved via autocomplete.
  const [stops, setStops] = useState([])
  const [passengers, setPassengers] = useState(1)
  const [luggage, setLuggage] = useState(0)
  const [childSeats, setChildSeats] = useState(0)
  const [notes, setNotes] = useState('')
  const [reference, setReference] = useState('')
  const [route, setRoute] = useState(null)
  const [selectedAddOns, setSelectedAddOns] = useState([])
  // The price is entered/edited on every booking — it's no longer purely
  // auto-calculated. `total` below still estimates a starting point once
  // enough trip details are filled in, but `priceTouched` stops that
  // estimate from overwriting a value that's already been typed in.
  const [manualPrice, setManualPrice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [profitText, setProfitText] = useState('')
  const [profitFocused, setProfitFocused] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)

  useEffect(() => {
    if (!isAdmin) return
    bookingsApi.providers().then(setProviderList).catch(() => setProviderList([]))
    bookingsApi.drivers().then(setDriverList).catch(() => setDriverList([]))
  }, [isAdmin])

  // Trip type and service type are no longer chosen by hand: every admin
  // booking is a one-way trip, and it counts as an airport transfer when a
  // flight number is entered or an airport is mentioned.
  const tripType = 'one_way'
  const serviceType =
    flightNumber.trim() || /airport/i.test(`${pickup.address} ${dropoff.address}`) ? 'Airport Transfer' : 'Chauffeur Service'
  const effectiveDistanceKm = route?.distanceKm
  const effectiveDurationMin = route?.durationMin

  const MAX_PASSENGERS = 20
  const MAX_LUGGAGE = 20

  // The price is typed in (no automatic estimate any more, since there's no
  // vehicle to price from).
  function handleManualPriceChange(value) {
    setManualPrice(value)
  }

  function toggleAddOn(id) {
    setSelectedAddOns((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]))
  }

  function addStop() {
    setStops((prev) => (prev.length >= STOPS_MAX ? prev : [...prev, { address: '', lat: null, lng: null }]))
  }
  function removeStop(index) {
    setStops((prev) => prev.filter((_, i) => i !== index))
  }
  function updateStopAddress(index, address) {
    setStops((prev) => prev.map((s, i) => (i === index ? { ...s, address, lat: null, lng: null } : s)))
  }
  function setStopPlace(index, place) {
    setStops((prev) => prev.map((s, i) => (i === index ? place : s)))
  }

  // Sends the pasted WhatsApp text to the server-side heuristic parser and
  // fills in whatever it could confidently detect. Nothing is created yet —
  // every field below stays editable so a bad guess is easy to fix before
  // hitting "Create Booking".
  async function handleParse() {
    if (!whatsappText.trim()) return
    setParsing(true)
    setError('')
    try {
      const result = await bookingsApi.parseWhatsapp(whatsappText)
      if (result.passenger_name) setPassengerName(result.passenger_name)
      if (result.passenger_phone) setPassengerPhone(result.passenger_phone)
      if (result.passenger_email) setPassengerEmail(result.passenger_email)
      if (result.pickup) setPickup({ address: result.pickup, lat: null, lng: null })
      if (result.dropoff) setDropoff({ address: result.dropoff, lat: null, lng: null })
      if (result.date) setDate(result.date)
      if (result.time) setTime(result.time)
      if (result.flight_number) setFlightNumber(result.flight_number)
      if (result.passengers) setPassengers(Math.min(MAX_PASSENGERS, Math.max(1, result.passengers)))
      if (result.suitcases != null) setLuggage(Math.min(MAX_LUGGAGE, Math.max(0, result.suitcases)))
      // Reference number has no dedicated field on the booking — fold it
      // into Notes (clearly labelled) alongside any detected note text so
      // it isn't lost, and stays visible/editable before the booking is
      // created.
      if (result.reference_number) setReference(result.reference_number)
      if (result.notes) setNotes(String(result.notes).slice(0, 250))
      setParseWarnings(result.warnings || [])
      setParsed(true)
    } catch (err) {
      setError(err.message || 'Failed to parse text')
    } finally {
      setParsing(false)
    }
  }

  // Price is optional — a booking can be created before the rate is
  // settled and filled in later. If something was typed, it still has to
  // be a valid non-negative number.
  const priceValue = manualPrice === '' ? 0 : Number(manualPrice)
  const priceValid = manualPrice === '' || (Number.isFinite(priceValue) && priceValue >= 0)

  // Destination, vehicle, and exact date/time are all optional at creation
  // time — a booking can be logged with just the essentials (name + pickup)
  // and the rest filled in later from the booking's detail view once it's
  // confirmed. Only passenger name, pickup, and (for hourly trips) hours
  // actually block submission.
  const canSubmit =
    passengerName &&
    pickup.address &&
    (!isAdmin || (passengerPhone && passengerEmail && dropoff.address)) &&
    priceValid

  // The submit button just goes disabled with no other feedback when one of
  // these is missing (a faded button is easy to miss and easy to mistake for
  // "broken") — spelling out what's still needed makes that obvious instead
  // of silent.
  const missingFields = []
  if (!passengerName) missingFields.push('passenger name')
  if (isAdmin && !passengerPhone) missingFields.push('phone')
  if (isAdmin && !passengerEmail) missingFields.push('email')
  if (!pickup.address) missingFields.push('pickup location')
  if (isAdmin && !dropoff.address) missingFields.push('drop-off')
  if (!priceValid) missingFields.push('a valid price')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    setSuccess(null)
    try {
      const extras = selectedAddOns.map((id) => ADD_ONS.find((a) => a.id === id))
      const { booking } = await bookingsApi.createProvider({
        passenger_name: passengerName,
        passenger_phone: passengerPhone,
        passenger_email: passengerEmail,
        pickup: pickup.address,
        dropoff: dropoff.address || undefined,
        date,
        time,
        trip_type: tripType,
        service_type: serviceType,
        flight_number: flightNumber.trim() || undefined,
        stop_addresses: stops.map((s) => s.address).filter(Boolean),
        child_seats: childSeats,
        passengers,
        suitcases: luggage,
        notes,
        reference: reference || undefined,
        extras,
        distance_km: effectiveDistanceKm,
        duration_min: effectiveDurationMin,
        total_price: priceValue,
        // All optional — omitted entirely for a plain provider account,
        // which the server would ignore from them anyway.
        provider_id: isAdmin && providerId ? providerId : undefined,
        driver_id: isAdmin && driverId ? driverId : undefined,
        driver_price: isAdmin && driverId && driverPrice !== '' ? driverPrice : undefined,
        provider_price: isAdmin && providerId && providerPrice !== '' ? providerPrice : undefined,
        received_via: receivedVia,
      })
      setSuccess(booking)
      showToast(`Booking #${booking.id} created for ${booking.passenger_name}.`)
      onCreated?.()
      // The success banner renders at the very top of this form — scroll
      // there so it's actually seen instead of landing off-screen above
      // wherever the person had scrolled to while filling it in.
      window.scrollTo({ top: 0, behavior: 'smooth' })
      // Reset everything for the next booking.
      setWhatsappText('')
      setParseWarnings([])
      setParsed(false)
      setPassengerName('')
      setPassengerPhone('')
      setPassengerEmail('')
      setPickup({ address: '', lat: null, lng: null })
      setDropoff({ address: '', lat: null, lng: null })
      setDate('')
      setTime('')
      setFlightNumber('')
      setStops([])
      setPassengers(1)
      setLuggage(0)
      setChildSeats(0)
      setNotes('')
      setReference('')
      setSelectedAddOns([])
      setRoute(null)
      setManualPrice('')
      setProviderId('')
      setDriverId('')
      setDriverPrice('')
      setProviderPrice('')
      setReceivedVia('manual')
    } catch (err) {
      setError(err.message || 'Failed to create booking')
    } finally {
      setSubmitting(false)
    }
  }

  const inputCls = 'w-full border border-black/15 px-3 py-2 text-sm'
  const labelCls = 'mb-1 block text-xs text-black/55'
  const customerPrice = priceValue
  const providerCost = isAdmin && providerId && providerPrice !== '' ? Number(providerPrice) || 0 : 0
  const driverCost = isAdmin && driverId && driverPrice !== '' ? Number(driverPrice) || 0 : 0
  const profit = customerPrice - providerCost - driverCost

  // Profit is editable: typing a profit works backwards by rewriting one of
  // the other fields so the numbers stay consistent — the driver price if a
  // driver is picked, else the provider charge, else the client price itself.
  function handleProfitChange(text) {
    setProfitText(text)
    if (text === '' || !Number.isFinite(Number(text))) return
    const wanted = Number(text)
    const round = (n) => String(Math.round(Math.max(0, n) * 100) / 100)
    if (driverId) setDriverPrice(round(customerPrice - providerCost - wanted))
    else if (providerId) setProviderPrice(round(customerPrice - wanted))
    else setManualPrice(round(wanted))
  }

  return (
    <section className="mx-auto max-w-3xl px-3 py-4 md:px-6 md:py-8">
      {success && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-green-600/30 bg-green-50 px-4 py-3">
          <p className="text-sm text-green-700">
            Booking #{success.id} created for {success.passenger_name} — {formatCurrency(success.total_price)}.
          </p>
          <button
            onClick={() => bookingsApi.downloadInvoice(success.id)}
            className="flex items-center gap-1 text-xs text-green-700 underline"
          >
            <Download size={12} /> Download invoice
          </button>
        </div>
      )}

      {/* Paste-from-WhatsApp: collapsed to save space */}
      <details className="mb-3 border border-black/10 bg-white" open={parsed || undefined}>
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium text-black">
          <Wand2 size={16} className="text-brand-gold" /> Paste from WhatsApp
        </summary>
        <div className="border-t border-black/10 p-4">
          <textarea
            rows={3}
            value={whatsappText}
            onChange={(e) => setWhatsappText(e.target.value)}
            placeholder="Paste the client's message here, then tap Parse & Autofill"
            className={inputCls}
          />
          <div className="mt-2 flex items-center gap-3">
            <Button type="button" onClick={handleParse} disabled={!whatsappText.trim() || parsing} className="!px-4 !py-2 text-sm">
              {parsing ? 'Parsing…' : 'Parse & Autofill'}
            </Button>
            {parsed && parseWarnings.length === 0 && (
              <span className="text-xs text-green-700">Detected — please double-check.</span>
            )}
          </div>
          {parseWarnings.length > 0 && (
            <div className="mt-2 flex flex-col gap-1 border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {parseWarnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </details>

      <form onSubmit={handleSubmit} className="border border-black/10 bg-white p-4 md:p-6">
        <h1 className="font-heading text-xl text-black">New Booking</h1>

        {isAdmin && (
          <div className="mt-3">
            <label className={labelCls}>Received via</label>
            <div className="flex flex-wrap gap-2">
              {RECEIVED_VIA.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReceivedVia(r.id)}
                  className={`border px-3 py-1.5 text-xs transition-colors ${
                    receivedVia === r.id ? 'border-brand-gold bg-brand-gold/10 text-brand-black' : 'border-black/15 text-black/60'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Customer Name *</label>
            <input required value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="Full name" className={inputCls} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Phone{isAdmin ? ' *' : ''}</label>
            <input required={isAdmin} value={passengerPhone} onChange={(e) => setPassengerPhone(e.target.value)} placeholder="Phone number" className={inputCls} />
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Email{isAdmin ? ' *' : ''}</label>
            <input type="email" required={isAdmin} value={passengerEmail} onChange={(e) => setPassengerEmail(e.target.value)} placeholder="Email" className={inputCls} />
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Pickup *</label>
            <PlacesAutocompleteInput
              isLoaded={mapsLoaded}
              value={pickup.address}
              onChange={(val) => setPickup((p) => ({ ...p, address: val }))}
              onPlaceSelected={setPickup}
              placeholder="Pickup location"
              className={`${inputCls} pr-9`}
            />
          </div>
          <div className="col-span-2">
            <label className={labelCls}>Drop{isAdmin ? ' *' : ''}</label>
            <PlacesAutocompleteInput
              isLoaded={mapsLoaded}
              value={dropoff.address}
              onChange={(val) => setDropoff((d) => ({ ...d, address: val }))}
              onPlaceSelected={setDropoff}
              placeholder="Drop-off location"
              className={`${inputCls} pr-9`}
            />
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Time</label>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Flight number</label>
            <input value={flightNumber} onChange={(e) => setFlightNumber(e.target.value)} placeholder="e.g. NZ103" className={inputCls} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Reference</label>
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Booking / PO number" className={inputCls} />
          </div>
        </div>

        {route && (
          <p className="mt-3 border border-black/10 bg-black/[0.02] px-3 py-2 text-xs text-black/70">
            Distance: {route.distanceKm} km · Time: ~{route.durationMin} min
          </p>
        )}
        <RouteInfo
          isLoaded={mapsLoaded}
          origin={pickup}
          destination={dropoff}
          waypoints={stops}
          onRouteCalculated={setRoute}
          hidden
        />

        {/* Counts + extras */}
        <div className="mt-3 grid grid-cols-3 gap-3">
          {[
            ['Passengers', passengers, setPassengers, 1, MAX_PASSENGERS],
            ['Luggage', luggage, setLuggage, 0, MAX_LUGGAGE],
            ['Child seats', childSeats, setChildSeats, 0, CHILD_SEAT_MAX],
          ].map(([label, val, set, min, max]) => (
            <div key={label}>
              <label className={labelCls}>{label}</label>
              <div className="flex items-center justify-between border border-black/15 px-2 py-1">
                <button type="button" onClick={() => set((v) => Math.max(min, v - 1))} className="px-2 text-lg text-black/50">−</button>
                <span className="text-sm">{val}</span>
                <button type="button" onClick={() => set((v) => Math.min(max, v + 1))} className="px-2 text-lg text-black/50">+</button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          {ADD_ONS.map((addOn) => (
            <label key={addOn.id} className="flex items-center gap-1.5 text-xs text-black/70">
              <input type="checkbox" checked={selectedAddOns.includes(addOn.id)} onChange={() => toggleAddOn(addOn.id)} />
              {addOn.name}
            </label>
          ))}
          {stops.length < STOPS_MAX && (
            <button type="button" onClick={addStop} className="flex items-center gap-1 text-xs text-brand-gold hover:underline">
              <Plus size={12} /> Add a stop
            </button>
          )}
        </div>
        {stops.length > 0 && (
          <div className="mt-2 flex flex-col gap-2">
            {stops.map((stop, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-4 shrink-0 text-xs text-black/40">{i + 1}.</span>
                <PlacesAutocompleteInput
                  isLoaded={mapsLoaded}
                  value={stop.address}
                  onChange={(val) => updateStopAddress(i, val)}
                  onPlaceSelected={(place) => setStopPlace(i, place)}
                  placeholder={`Stop ${i + 1} address`}
                  className={`${inputCls} pr-9`}
                />
                <button type="button" onClick={() => removeStop(i)} aria-label="Remove stop" className="shrink-0 text-black/40 hover:text-red-500">
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3">
          <label className={labelCls}>Notes</label>
          <textarea
            maxLength={250}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Special requests or extra information"
            className={inputCls}
          />
        </div>

        {/* Dispatch */}
        {isAdmin && (
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-black/10 pt-3">
            <div>
              <label className={labelCls}>Provider</label>
              <select value={providerId} onChange={(e) => setProviderId(e.target.value)} className={inputCls}>
                <option value="">None (direct)</option>
                {providerList.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Driver</label>
              <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={inputCls}>
                <option value="">Assign later</option>
                {driverList.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            {providerId && (
              <div>
                <label className={labelCls}>Provider charge (NZD)</label>
                <input type="number" min="0" step="0.01" value={providerPrice} onChange={(e) => setProviderPrice(e.target.value)} placeholder="0.00" className={inputCls} />
              </div>
            )}
            {driverId && (
              <div>
                <label className={labelCls}>Driver price (NZD)</label>
                <input type="number" min="0" step="0.01" value={driverPrice} onChange={(e) => setDriverPrice(e.target.value)} placeholder="0.00" className={inputCls} />
              </div>
            )}
          </div>
        )}

        {/* Price + profit */}
        <div className="mt-3 border-t border-black/10 pt-3">
          <label className={labelCls}>Total price charged to client (NZD)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={manualPrice}
            onChange={(e) => handleManualPriceChange(e.target.value)}
            placeholder="0.00"
            className={`${inputCls} text-base text-brand-gold`}
          />
          {isAdmin && (
            <div className="mt-3 border border-black/10 bg-black/[0.02] px-3 py-2 text-sm">
              <div className="flex justify-between text-black/60"><span>Client price</span><span>{formatCurrency(customerPrice)}</span></div>
              {providerCost > 0 && (
                <div className="flex justify-between text-black/60"><span>− Provider charge</span><span>{formatCurrency(providerCost)}</span></div>
              )}
              {driverCost > 0 && (
                <div className="flex justify-between text-black/60"><span>− Driver price</span><span>{formatCurrency(driverCost)}</span></div>
              )}
              <div className="mt-2 border-t border-black/10 pt-2">
                <label className={labelCls}>Profit (NZD) — edit to set the driver/provider cost automatically</label>
                <input
                  type="number"
                  step="0.01"
                  value={profitFocused ? profitText : String(Math.round(profit * 100) / 100)}
                  onFocus={() => { setProfitText(String(Math.round(profit * 100) / 100)); setProfitFocused(true) }}
                  onBlur={() => setProfitFocused(false)}
                  onChange={(e) => handleProfitChange(e.target.value)}
                  className={`${inputCls} font-semibold ${profit < 0 ? 'text-red-600' : 'text-green-700'}`}
                />
              </div>
            </div>
          )}
        </div>

        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
        {!canSubmit && !submitting && missingFields.length > 0 && (
          <p className="mt-3 text-xs text-amber-700">Still needed: {missingFields.join(', ')}</p>
        )}

        <Button type="submit" disabled={!canSubmit || submitting} className="mt-3 w-full">
          {submitting ? 'Creating booking…' : 'Create Booking'}
        </Button>
      </form>
    </section>
  )
}
