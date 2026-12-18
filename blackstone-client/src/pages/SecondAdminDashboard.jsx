import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, List, CalendarDays, CalendarPlus, PlusCircle, ChevronRight, Wand2 } from 'lucide-react'
import DownloadPreviewButtons from '../components/DownloadPreviewButtons'
import PageMeta from '../components/PageMeta'
import BookingCalendar from '../components/BookingCalendar'
import StatusBadge from '../components/StatusBadge'
import AdminNewBookingTab from '../components/AdminNewBookingTab'
import BookingDetailsModal from '../components/BookingDetailsModal'
import { bookings as bookingsApi } from '../utils/api'
import { formatCurrency, formatDate } from '../utils/helpers'
import { googleCalendarUrl } from '../utils/googleCalendar'
import { IS_APP } from '../utils/appMode'

const STATUS_OPTIONS = ['pending', 'assigned', 'en_route', 'arrived', 'completed', 'archived', 'cancelled']
const PAYMENT_OPTIONS = ['pending', 'paid', 'failed', 'refunded']

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export default function SecondAdminDashboard() {
  const [list, setList] = useState([])
  const [drivers, setDrivers] = useState([])
  const [providers, setProviders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [driverInputs, setDriverInputs] = useState({})
  const [driverPriceInputs, setDriverPriceInputs] = useState({})
  const [assigningId, setAssigningId] = useState(null)
  const [cancellingId, setCancellingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [view, setView] = useState(() => (new URLSearchParams(window.location.search).get('view') === 'new' ? 'new' : 'list'))
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [selectedBooking, setSelectedBooking] = useState(null)

  // Seeded from the URL on first render (e.g. /admin?status=pending, linked
  // from the Dashboard's stat cards) so landing here already shows the
  // filtered list instead of making the admin re-apply it by hand. Once
  // loaded, filtering here still works purely off local state as before —
  // this doesn't keep the URL in sync with later changes.
  const [searchParams] = useSearchParams()
  // Phone app: the bottom bar's "New" tab links to /admin?view=new, so follow
  // that param after the first render too (the page stays mounted between tabs).
  const viewParam = searchParams.get('view')
  useEffect(() => {
    if (viewParam === 'new') setView('new')
    else setView((v) => (v === 'new' ? 'list' : v))
  }, [viewParam])
  const [status, setStatus] = useState(searchParams.get('status') || '')
  const [paymentStatus, setPaymentStatus] = useState(searchParams.get('payment_status') || '')
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') || '')
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') || '')
  const [sort, setSort] = useState('date_desc')
  // Online = customers booking via the website/app; Admin = entered by staff
  // (or a provider) from the admin form.
  const [source, setSource] = useState('online')
  const [driverFilter, setDriverFilter] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [providerFilter, setProviderFilter] = useState('')

  function buildQuery() {
    const params = new URLSearchParams()
    if (status) params.set('status', status)
    if (paymentStatus) params.set('payment_status', paymentStatus)
    if (dateFrom) params.set('date_from', dateFrom)
    if (dateTo) params.set('date_to', dateTo)
    if (sort) params.set('sort', sort)
    if (source) params.set('source', source)
    if (driverFilter) params.set('driver_id', driverFilter)
    if (providerFilter) params.set('provider_id', providerFilter)
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  function load() {
    setLoading(true)
    bookingsApi
      .all(buildQuery())
      .then(setList)
      .catch((err) => setError(err.message || 'Failed to load bookings'))
      .finally(() => setLoading(false))
  }

  useEffect(load, [status, paymentStatus, dateFrom, dateTo, sort, source, driverFilter, providerFilter])

  useEffect(() => {
    bookingsApi.drivers().then(setDrivers).catch(() => setDrivers([]))
    bookingsApi.providers().then(setProviders).catch(() => setProviders([]))
  }, [])

  // Keeps an open detail popup showing live data — e.g. assigning a driver
  // or cancelling from inside the popup updates `list` via load(), and this
  // reflects that back into the still-open selectedBooking instead of going
  // stale until the popup is closed and reopened.
  useEffect(() => {
    if (!selectedBooking) return
    const updated = list.find((b) => b.id === selectedBooking.id)
    if (updated) setSelectedBooking(updated)
  }, [list])

  async function assignDriver(id) {
    const driverId = driverInputs[id]
    if (!driverId) return
    setAssigningId(id)
    try {
      // Price is optional — leave the field blank to assign a driver
      // without setting/changing their pay for this ride.
      const priceInput = driverPriceInputs[id]
      await bookingsApi.assignDriver(id, driverId, priceInput === '' || priceInput == null ? undefined : priceInput)
      load()
    } catch (err) {
      setError(err.message || 'Failed to assign driver')
    } finally {
      setAssigningId(null)
    }
  }

  async function cancelBooking(id) {
    if (!window.confirm('Cancel this booking? This can\'t be undone.')) return
    setCancellingId(id)
    try {
      await bookingsApi.cancel(id)
      load()
    } catch (err) {
      setError(err.message || 'Failed to cancel booking')
    } finally {
      setCancellingId(null)
    }
  }

  async function deleteBooking(id) {
    if (!window.confirm('Permanently delete this booking? This removes it entirely and can\'t be undone.')) return
    setDeletingId(id)
    try {
      await bookingsApi.remove(id)
      load()
    } catch (err) {
      setError(err.message || 'Failed to delete booking')
    } finally {
      setDeletingId(null)
    }
  }

  function DeleteControl({ b }) {
    return (
      <button
        disabled={deletingId === b.id}
        onClick={() => deleteBooking(b.id)}
        className="text-xs text-red-600 hover:underline disabled:opacity-40"
      >
        {deletingId === b.id ? 'Deleting…' : 'Delete'}
      </button>
    )
  }

  function CancelControl({ b }) {
    if (['completed', 'archived', 'cancelled'].includes(b.booking_status)) return <span className="text-xs text-brand-black/30">—</span>
    return (
      <button
        disabled={cancellingId === b.id}
        onClick={() => cancelBooking(b.id)}
        className="text-xs text-red-500 hover:underline disabled:opacity-40"
      >
        {cancellingId === b.id ? 'Cancelling…' : 'Cancel'}
      </button>
    )
  }

  function AssignDriverControl({ b }) {
    // Falls back to whatever driver is already assigned, so the dropdown
    // reflects current state instead of always starting blank.
    const selected = driverInputs[b.id] ?? (b.driver_id ? String(b.driver_id) : '')
    const priceValue = driverPriceInputs[b.id] ?? (b.driver_price != null ? String(b.driver_price) : '')
    return (
      <div className="flex flex-wrap gap-2">
        <select
          value={selected}
          onChange={(e) => setDriverInputs((prev) => ({ ...prev, [b.id]: e.target.value }))}
          className="border border-brand-black/15 px-2 py-1 text-xs"
        >
          <option value="">Select driver…</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        {/* Optional — what the driver gets paid for this ride, separate
            from and never shown alongside the customer's total. */}
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="Driver price (optional)"
          value={priceValue}
          onChange={(e) => setDriverPriceInputs((prev) => ({ ...prev, [b.id]: e.target.value }))}
          className="w-36 border border-brand-black/15 px-2 py-1 text-xs"
        />
        <button
          disabled={assigningId === b.id || !selected}
          onClick={() => assignDriver(b.id)}
          className="border border-brand-gold px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold hover:text-brand-black disabled:opacity-40"
        >
          Assign
        </button>
      </div>
    )
  }

  const activeFilters = [status, paymentStatus, driverFilter, providerFilter, dateFrom, dateTo].filter(Boolean).length

  const dayBookings = list.filter((b) => b.date && sameDay(new Date(b.date), selectedDate))

  return (
    <div>
      <PageMeta title="Admin Dashboard" description="All bookings — BlackStone Chauffeur admin." />

      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className={`font-heading text-brand-black ${IS_APP ? 'text-2xl' : 'text-3xl'}`}>All Bookings</h1>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex border border-brand-black/15">
              <button
                onClick={() => setView('list')}
                className={`flex items-center gap-1 px-3 py-2 text-xs ${view === 'list' ? 'bg-brand-black text-white' : 'text-brand-black/60'}`}
              >
                <List size={14} /> List
              </button>
              <button
                onClick={() => setView('calendar')}
                className={`flex items-center gap-1 px-3 py-2 text-xs ${view === 'calendar' ? 'bg-brand-black text-white' : 'text-brand-black/60'}`}
              >
                <CalendarDays size={14} /> Calendar
              </button>
              {/* In the phone app, New Booking lives in the bottom bar instead. */}
              {!IS_APP && (
                <button
                  onClick={() => setView('new')}
                  className={`flex items-center gap-1 px-3 py-2 text-xs ${view === 'new' ? 'bg-brand-black text-white' : 'text-brand-black/60'}`}
                >
                  <PlusCircle size={14} /> New Booking
                </button>
              )}
            </div>
            {view !== 'new' && (
              <>
                {IS_APP && (
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    className="flex items-center gap-1 border border-brand-black/20 px-3 py-2 text-xs text-brand-black"
                  >
                    <SlidersHorizontal size={13} /> Filters
                    {activeFilters > 0 && (
                      <span className="ml-1 rounded-full bg-brand-gold px-1.5 text-[10px] font-semibold text-brand-black">{activeFilters}</span>
                    )}
                  </button>
                )}
                <DownloadPreviewButtons
                  disabled={!list.length}
                  loadRows={() => bookingsApi.all(buildQuery())}
                  downloadCsv={() => bookingsApi.downloadAllCsv(buildQuery())}
                  downloadPdf={() => bookingsApi.downloadAllReport(buildQuery())}
                  summary={`${source === 'online' ? 'Online' : 'Admin'} bookings${status ? ` · ${status.replace('_', ' ')}` : ''}${paymentStatus ? ` · ${paymentStatus}` : ''}${dateFrom || dateTo ? ` · ${dateFrom || 'start'} to ${dateTo || 'now'}` : ''}`}
                />
              </>
            )}
          </div>
        </div>

        {view === 'new' && IS_APP && (
          <Link
            to="/admin/paste"
            className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-brand-gold bg-white py-3 text-sm font-semibold text-brand-black"
          >
            <Wand2 size={16} className="text-brand-gold" /> Paste multiple bookings
          </Link>
        )}
        {view === 'new' && <AdminNewBookingTab onCreated={load} />}

        {view !== 'new' && (
        <>
        <div className="mt-6 flex border border-brand-black/15 text-sm">
          {[
            { id: 'online', label: 'Online bookings' },
            { id: 'admin', label: 'Admin bookings' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSource(t.id)}
              className={`flex-1 px-4 py-3 ${source === t.id ? 'bg-brand-black text-white' : 'text-brand-black/60'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className={`mt-4 flex-wrap gap-3 ${IS_APP && !showFilters ? 'hidden' : 'flex'}`}>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm">
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
          <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm">
            <option value="">All payment statuses</option>
            {PAYMENT_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={driverFilter} onChange={(e) => setDriverFilter(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm">
            <option value="">All drivers</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm">
            <option value="">All providers</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm" />
          <span className="self-center text-sm text-brand-black/40">to</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm" />
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="border border-brand-black/15 px-3 py-2 text-sm">
            <option value="date_desc">Newest trip first</option>
            <option value="date_asc">Oldest trip first</option>
            <option value="created_desc">Recently booked</option>
            <option value="price_desc">Highest price</option>
            <option value="price_asc">Lowest price</option>
          </select>
        </div>

        {loading && <p className="mt-8 text-brand-black/50">Loading…</p>}
        {error && <p className="mt-8 text-red-500">{error}</p>}

        {!loading && !error && view === 'list' && (
          <div className="mt-6">
            {IS_APP ? (
              <div className="flex flex-col gap-2">
                {list.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBooking(b)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-black/5 bg-white px-4 py-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-brand-black">{b.passenger_name || b.customer_name || '—'}</p>
                        <p className="shrink-0 text-sm font-semibold text-brand-black">{formatCurrency(b.total_price)}</p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-brand-black/55">
                        {formatDate(b.date)}{b.time ? ` · ${String(b.time).slice(0, 5)}` : ''}
                        {' · '}{{ online_web: 'Website', online_app: 'App', admin: 'Admin', provider: 'Provider' }[b.booking_source] || ''}
                        {b.received_via ? ` · ${b.received_via}` : ''}
                      </p>
                      <p className="truncate text-xs text-brand-black/45">
                        {b.pickup || 'No pickup'}{b.dropoff ? ` → ${b.dropoff}` : ''}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <StatusBadge status={b.booking_status} />
                        <span className="text-[11px] capitalize text-brand-black/50">{b.payment_status}</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-brand-black/30" />
                  </button>
                ))}
              </div>
            ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-brand-black/10 text-left text-brand-black/50">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Source</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Payment</th>
                  <th className="py-2 pr-4">Total</th>
                  <th className="py-2 pr-4" />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => setSelectedBooking(b)}
                    className="cursor-pointer border-b border-brand-black/5 hover:bg-brand-black/[0.03]"
                  >
                    <td className="py-3 pr-4">{formatDate(b.date)}</td>
                    <td className="py-3 pr-4">{b.passenger_name || b.customer_name || '—'}</td>
                    <td className="py-3 pr-4 text-xs text-brand-black/60">
                      {{ online_web: 'Website', online_app: 'App', admin: 'Admin', provider: 'Provider' }[b.booking_source] || '—'}
                      {b.received_via ? ` · ${b.received_via}` : ''}
                    </td>
                    <td className="py-3 pr-4"><StatusBadge status={b.booking_status} /></td>
                    <td className="py-3 pr-4 capitalize">{b.payment_status}</td>
                    <td className="py-3 pr-4">{formatCurrency(b.total_price)}</td>
                    <td className="py-3 pr-4 text-brand-black/30">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
            {!list.length && <p className="py-8 text-brand-black/50">No bookings found.</p>}
          </div>
        )}

        {!loading && !error && view === 'calendar' && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
            <BookingCalendar bookings={list} selectedDate={selectedDate} onSelectDate={setSelectedDate} />

            <div className="border border-brand-black/10 bg-white p-5">
              <p className="font-heading text-base text-brand-black">
                {selectedDate.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
              <div className="mt-4 flex flex-col gap-4">
                {dayBookings.length === 0 && <p className="text-sm text-brand-black/40">No bookings on this day.</p>}
                {dayBookings.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBooking(b)}
                    className="flex items-center justify-between gap-3 border-b border-brand-black/5 pb-4 text-left last:border-0 last:pb-0 hover:opacity-70"
                  >
                    <div>
                      <p className="text-sm font-medium text-brand-black">
                        {b.time ? String(b.time).slice(0, 5) : 'TBC'} — {b.pickup} → {b.dropoff || 'Destination TBC'}
                      </p>
                      <p className="mt-1 text-xs text-brand-black/50">
                        {b.passenger_name || b.customer_name || '—'} · {formatCurrency(b.total_price)}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <StatusBadge status={b.booking_status} />
                        <span className="text-xs capitalize text-brand-black/50">Payment: {b.payment_status}</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-brand-black/30" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        </>
        )}
      </section>

      <BookingDetailsModal
        booking={selectedBooking}
        drivers={drivers}
        providers={providers}
        onClose={() => setSelectedBooking(null)}
        onUpdated={load}
        actions={
          selectedBooking && (
            <>
              {/* Called as a plain function (not <AssignDriverControl />) on purpose:
                  it's defined inside this component, so as a JSX element it was a
                  brand-new component type on every keystroke — React remounted the
                  inputs each time and the keyboard closed after one digit. */}
              {AssignDriverControl({ b: selectedBooking })}
              <button
                onClick={() => bookingsApi.downloadInvoice(selectedBooking.id)}
                className="text-xs text-brand-gold hover:underline"
              >
                Download invoice
              </button>
              <a
                href={googleCalendarUrl(selectedBooking)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-xs text-brand-black/50 hover:text-brand-gold"
              >
                <CalendarPlus size={13} /> Add to Google Calendar
              </a>
              <CancelControl b={selectedBooking} />
              <DeleteControl b={selectedBooking} />
            </>
          )
        }
      />
    </div>
  )
}
