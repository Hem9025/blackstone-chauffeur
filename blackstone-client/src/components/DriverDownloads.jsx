import { useState } from 'react'
import { bookings as bookingsApi } from '../utils/api'
import DownloadPreviewButtons from './DownloadPreviewButtons'

// CSV / PDF download of the driver's own rides (shows their pay only — the
// server never includes the customer's price). Used on the website driver
// page and in the phone app. Both buttons open a preview first.
export default function DriverDownloads({ disabled, className = '' }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')

  // `rows` = what the preview showed; sending their ids makes the file match it exactly.
  function qs(rows) {
    const params = new URLSearchParams()
    if (rows) params.set('ids', rows.map((r) => r.id).join(','))
    if (from) params.set('date_from', from)
    if (to) params.set('date_to', to)
    if (status) params.set('status', status)
    return params.toString() ? `?${params.toString()}` : ''
  }

  const summary = [status ? status.replace('_', ' ') : 'all statuses', from || to ? `${from || 'start'} to ${to || 'now'}` : '']
    .filter(Boolean)
    .join(' · ')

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
      <DownloadPreviewButtons
        disabled={disabled}
        loadRows={() => bookingsApi.driver(qs())}
        downloadCsv={(rows) => bookingsApi.downloadDriverCsv(qs(rows))}
        downloadPdf={(rows) => bookingsApi.downloadDriverReport(qs(rows))}
        summary={summary}
        priceKey="driver_price"
        priceLabel="Pay"
        showPayment={false}
      />
    </div>
  )
}
