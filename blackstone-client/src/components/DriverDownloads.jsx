import { useState } from 'react'
import { Download, FileText, X } from 'lucide-react'
import { bookings as bookingsApi } from '../utils/api'
import { formatCurrency, formatDate } from '../utils/helpers'

// CSV / PDF download of the driver's own rides (shows their pay only — the
// server never includes the customer's price). Used on the website driver
// page and in the phone app. Tapping CSV/PDF first opens a preview of exactly
// the rides the filters match (loaded from the server with the same filters
// the file will use), and the file is only downloaded on confirm.
export default function DriverDownloads({ disabled, className = '' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')
  const [preview, setPreview] = useState(null) // { kind, rows, qs }

  function buildQs() {
    const params = new URLSearchParams()
    if (from) params.set('date_from', from)
    if (to) params.set('date_to', to)
    if (status) params.set('status', status)
    return params.toString() ? `?${params.toString()}` : ''
  }

  async function openPreview(kind) {
    setBusy(true)
    setError('')
    try {
      const qs = buildQs()
      const rows = await bookingsApi.driver(qs)
      setPreview({ kind, rows, qs })
    } catch (err) {
      setError(err.message || 'Could not load preview')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDownload() {
    setBusy(true)
    setError('')
    try {
      await (preview.kind === 'csv' ? bookingsApi.downloadDriverCsv(preview.qs) : bookingsApi.downloadDriverReport(preview.qs))
      setPreview(null)
    } catch (err) {
      setError(err.message || 'Download failed')
    } finally {
      setBusy(false)
    }
  }

  const btn =
    'flex items-center justify-center gap-1 border border-brand-black/20 px-3 py-2 text-xs text-brand-black hover:bg-brand-black hover:text-white disabled:opacity-40'
  const total = preview ? preview.rows.reduce((s, r) => s + (r.booking_status === 'cancelled' ? 0 : Number(r.driver_price) || 0), 0) : 0

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" className="border border-brand-black/15 px-2 py-1.5 text-xs" />
        <span className="text-xs text-brand-black/40">to</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" className="border border-brand-black/15 px-2 py-1.5 text-xs" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="border border-brand-black/15 px-2 py-1.5 text-xs">
          <option value="">All statuses</option>
          {['assigned', 'en_route', 'arrived', 'completed', 'cancelled'].map((s) => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => openPreview('csv')} disabled={disabled || busy} className={btn}>
          <Download size={13} /> CSV
        </button>
        <button type="button" onClick={() => openPreview('pdf')} disabled={disabled || busy} className={btn}>
          <FileText size={13} /> PDF
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

      {preview && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPreview(null)}>
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col bg-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-black/10 p-4">
              <div>
                <p className="font-heading text-lg text-brand-black">Preview — {preview.kind.toUpperCase()}</p>
                <p className="text-xs text-black/50">
                  {preview.rows.length} ride{preview.rows.length === 1 ? '' : 's'}
                  {status ? ` · ${status.replace('_', ' ')}` : ' · all statuses'}
                  {from || to ? ` · ${from || 'start'} to ${to || 'now'}` : ''}
                  {' · '}Total pay {formatCurrency(total)}
                </p>
              </div>
              <button type="button" onClick={() => setPreview(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="overflow-auto p-4">
              {preview.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-black/50">No rides match these filters.</p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-black/10 text-left text-black/50">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Passenger</th>
                      <th className="py-2 pr-3">Route</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Pay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.id} className="border-b border-black/5 align-top">
                        <td className="py-2 pr-3 whitespace-nowrap">{formatDate(r.date)}{r.time ? ` ${String(r.time).slice(0, 5)}` : ''}</td>
                        <td className="py-2 pr-3">{r.passenger_name || r.customer_name || '—'}</td>
                        <td className="py-2 pr-3">{r.pickup || '—'}{r.dropoff ? ` → ${r.dropoff}` : ''}</td>
                        <td className="py-2 pr-3 capitalize">{String(r.booking_status || '').replace('_', ' ')}</td>
                        <td className="py-2 text-right">{r.driver_price != null ? formatCurrency(r.driver_price) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-black/10 p-4">
              <button type="button" onClick={() => setPreview(null)} className={btn}>Cancel</button>
              <button
                type="button"
                onClick={confirmDownload}
                disabled={busy || preview.rows.length === 0}
                className="flex items-center gap-1 bg-brand-black px-4 py-2 text-xs text-white disabled:opacity-40"
              >
                <Download size={13} /> {busy ? 'Preparing…' : `Download ${preview.kind.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
