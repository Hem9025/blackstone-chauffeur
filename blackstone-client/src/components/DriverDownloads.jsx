import { useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { bookings as bookingsApi } from '../utils/api'

// CSV / PDF download of the driver's own rides (shows their pay only — the
// server never includes the customer's price). Used on the website driver
// page and in the phone app.
export default function DriverDownloads({ disabled, className = '' }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState('')

  async function run(kind) {
    setBusy(kind)
    setError('')
    try {
      const params = new URLSearchParams()
      if (from) params.set('date_from', from)
      if (to) params.set('date_to', to)
      if (status) params.set('status', status)
      const qs = params.toString() ? `?${params.toString()}` : ''
      await (kind === 'csv' ? bookingsApi.downloadDriverCsv(qs) : bookingsApi.downloadDriverReport(qs))
    } catch (err) {
      setError(err.message || 'Download failed')
    } finally {
      setBusy('')
    }
  }

  const btn =
    'flex items-center justify-center gap-1 border border-brand-black/20 px-3 py-2 text-xs text-brand-black hover:bg-brand-black hover:text-white disabled:opacity-40'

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
        <button type="button" onClick={() => run('csv')} disabled={disabled || !!busy} className={btn}>
          <Download size={13} /> {busy === 'csv' ? 'Preparing…' : 'CSV'}
        </button>
        <button type="button" onClick={() => run('pdf')} disabled={disabled || !!busy} className={btn}>
          <FileText size={13} /> {busy === 'pdf' ? 'Preparing…' : 'PDF'}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  )
}
