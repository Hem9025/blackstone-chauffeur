import { useState } from 'react'
import { Download, FileText, X } from 'lucide-react'
import { formatCurrency, formatDate } from '../utils/helpers'

const DEFAULT_BTN =
  'flex items-center justify-center gap-1 border border-brand-black/20 px-3 py-2 text-xs text-brand-black hover:bg-brand-black hover:text-white disabled:opacity-40'

/**
 * CSV + PDF buttons that open a preview popup first. Tapping a button calls
 * `loadRows()` (which must fetch with the SAME filters the file will use) and
 * shows the matching rides/bookings; the file is only downloaded when the
 * person confirms.
 *
 * Props: loadRows() -> Promise<row[]>, downloadCsv(), downloadPdf(),
 * summary (string describing active filters), priceKey/priceLabel (which
 * money column to total), showPayment (show payment column).
 */
export default function DownloadPreviewButtons({
  loadRows,
  downloadCsv,
  downloadPdf,
  summary = '',
  priceKey = 'total_price',
  priceLabel = 'Total',
  showPayment = true,
  disabled = false,
  btnClass = DEFAULT_BTN,
  className = '',
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null) // { kind, rows }

  async function open(kind) {
    setBusy(true)
    setError('')
    try {
      const rows = await loadRows()
      setPreview({ kind, rows: Array.isArray(rows) ? rows : [] })
    } catch (err) {
      setError(err.message || 'Could not load preview')
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await (preview.kind === 'csv' ? downloadCsv(preview.rows) : downloadPdf(preview.rows))
      setPreview(null)
    } catch (err) {
      setError(err.message || 'Download failed')
    } finally {
      setBusy(false)
    }
  }

  const total = preview
    ? preview.rows.reduce((s, r) => s + (r.booking_status === 'cancelled' ? 0 : Number(r[priceKey]) || 0), 0)
    : 0

  return (
    <div className={className}>
      <div className="flex gap-2">
        <button type="button" onClick={() => open('csv')} disabled={disabled || busy} className={btnClass}>
          <Download size={13} /> CSV
        </button>
        <button type="button" onClick={() => open('pdf')} disabled={disabled || busy} className={btnClass}>
          <FileText size={13} /> PDF
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

      {preview && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setPreview(null)}>
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col bg-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-black/10 p-4">
              <div>
                <p className="font-heading text-lg text-brand-black">Preview — {preview.kind.toUpperCase()}</p>
                <p className="text-xs text-black/50">
                  {preview.rows.length} booking{preview.rows.length === 1 ? '' : 's'}
                  {summary ? ` · ${summary}` : ''}
                  {' · '}{priceLabel} {formatCurrency(total)}
                </p>
              </div>
              <button type="button" onClick={() => setPreview(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="overflow-auto p-4">
              {preview.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-black/50">Nothing matches these filters.</p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-black/10 text-left text-black/50">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Passenger</th>
                      <th className="py-2 pr-3">Route</th>
                      <th className="py-2 pr-3">Status</th>
                      {showPayment && <th className="py-2 pr-3">Payment</th>}
                      <th className="py-2 text-right">{priceLabel}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.id} className="border-b border-black/5 align-top">
                        <td className="whitespace-nowrap py-2 pr-3">{r.date ? formatDate(r.date) : '—'}{r.time ? ` ${String(r.time).slice(0, 5)}` : ''}</td>
                        <td className="py-2 pr-3">{r.passenger_name || r.customer_name || '—'}</td>
                        <td className="py-2 pr-3">{r.pickup || '—'}{r.dropoff ? ` → ${r.dropoff}` : ''}</td>
                        <td className="py-2 pr-3 capitalize">{String(r.booking_status || '').replace('_', ' ')}</td>
                        {showPayment && <td className="py-2 pr-3 capitalize">{r.payment_status || '—'}</td>}
                        <td className="py-2 text-right">{r[priceKey] != null ? formatCurrency(r[priceKey]) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-black/10 p-4">
              <button type="button" onClick={() => setPreview(null)} className={btnClass}>Cancel</button>
              <button
                type="button"
                onClick={confirm}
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
