import PDFDocument from 'pdfkit'
import { safeFilename } from './downloadName.js'

const GOLD = '#c9a227'
const BLACK = '#0a0a0a'
const GREY = '#6b6b6b'
const LINE = '#d9d9d9'
const HEAD_BG = '#0a0a0a'
const ZEBRA = '#f6f5f2'

const SOURCE_LABELS = {
  online_web: 'Online (web)',
  online_app: 'Online (app)',
  admin: 'Admin',
  provider: 'Provider',
}

function money(n) {
  return `$${Number(n || 0).toFixed(2)}`
}

function pretty(status) {
  return String(status || '—').replace(/_/g, ' ')
}

// Plain-ASCII text only: the built-in PDF fonts can't draw arrows, em dashes
// or emoji and print garbage for them.
function clean(value) {
  return String(value ?? '')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7E -ÿ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Streams a landscape PDF report with a real table (bordered cells, shaded
 * header repeated on every page, wrapped text, totals row) directly to an
 * Express response — used by every "download as PDF" button.
 */
export function streamBookingsReport(res, bookings, title, { priceKey = 'total_price', priceLabel = 'Total', includePayment = true } = {}) {
  const showSource = bookings.some((b) => b.booking_source)
  const columns = [
    { label: 'Date', width: 52, get: (b) => (b.date ? new Date(b.date).toLocaleDateString('en-NZ') : '-') },
    { label: 'Time', width: 34, get: (b) => (b.time ? String(b.time).slice(0, 5) : '-') },
    { label: 'Passenger', width: 84, get: (b) => b.passenger_name || b.customer_name || '-' },
    { label: 'Pickup', width: 150, get: (b) => b.pickup || '-' },
    { label: 'Drop-off', width: 150, get: (b) => b.dropoff || '-' },
    { label: 'Vehicle', width: 62, get: (b) => b.vehicle_name || '-' },
    ...(showSource ? [{ label: 'Source', width: 54, get: (b) => SOURCE_LABELS[b.booking_source] || '-' }] : []),
    { label: 'Status', width: 52, get: (b) => pretty(b.booking_status) },
    ...(includePayment ? [{ label: 'Payment', width: 46, get: (b) => pretty(b.payment_status) }] : []),
    { label: priceLabel, width: 54, align: 'right', get: (b) => money(b[priceKey]) },
  ]
  const tableWidth = columns.reduce((s, c) => s + c.width, 0)

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: 30, left: 30, right: 30, bottom: 10 } })
  const left = 30
  const pageBottom = doc.page.height - 36
  const PAD = 4
  const FONT_SIZE = 7.5

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename="${safeFilename(title, 'pdf')}"`)
  doc.pipe(res)

  let pageNo = 1
  let y = 30

  function footer() {
    doc.font('Helvetica').fontSize(7).fillColor(GREY)
    doc.text(`Page ${pageNo}`, left, doc.page.height - 24, { width: tableWidth, align: 'right', lineBreak: false })
  }

  function drawHeaderRow() {
    const h = 18
    doc.rect(left, y, tableWidth, h).fill(HEAD_BG)
    let x = left
    doc.font('Helvetica-Bold').fontSize(FONT_SIZE).fillColor('#ffffff')
    columns.forEach((c) => {
      doc.text(c.label, x + PAD, y + 5.5, { width: c.width - PAD * 2, align: c.align || 'left', lineBreak: false })
      x += c.width
    })
    y += h
  }

  // Title block (first page only)
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(16).text('BlackStone Chauffeur', left, y, { lineBreak: false })
  y += 20
  doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(10).text(clean(title), left, y, { lineBreak: false })
  y += 14
  doc.fillColor(GREY).font('Helvetica').fontSize(8)
    .text(`Generated ${new Date().toLocaleDateString('en-NZ')}  |  ${bookings.length} booking(s)`, left, y, { lineBreak: false })
  y += 18

  drawHeaderRow()

  let total = 0
  bookings.forEach((b, index) => {
    const cells = columns.map((c) => clean(c.get(b)))
    doc.font('Helvetica').fontSize(FONT_SIZE)
    const heights = cells.map((text, i) => doc.heightOfString(text || ' ', { width: columns[i].width - PAD * 2 }))
    const rowH = Math.max(...heights) + PAD * 2

    if (y + rowH > pageBottom) {
      footer()
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 30, left: 30, right: 30, bottom: 10 } })
      pageNo += 1
      y = 30
      drawHeaderRow()
    }

    if (index % 2 === 1) doc.rect(left, y, tableWidth, rowH).fill(ZEBRA)
    doc.font('Helvetica').fontSize(FONT_SIZE).fillColor(BLACK)
    let x = left
    cells.forEach((text, i) => {
      doc.text(text, x + PAD, y + PAD, { width: columns[i].width - PAD * 2, align: columns[i].align || 'left' })
      x += columns[i].width
    })
    // Row bottom line + vertical cell lines
    doc.strokeColor(LINE).lineWidth(0.5)
    doc.moveTo(left, y + rowH).lineTo(left + tableWidth, y + rowH).stroke()
    x = left
    columns.forEach((c) => {
      doc.moveTo(x, y).lineTo(x, y + rowH).stroke()
      x += c.width
    })
    doc.moveTo(left + tableWidth, y).lineTo(left + tableWidth, y + rowH).stroke()
    y += rowH
    if (!['cancelled'].includes(b.booking_status)) total += Number(b[priceKey] || 0)
  })

  if (!bookings.length) {
    doc.font('Helvetica').fontSize(9).fillColor(GREY).text('No bookings found.', left, y + 8, { lineBreak: false })
    y += 24
  } else {
    if (y + 22 > pageBottom) {
      footer()
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 30, left: 30, right: 30, bottom: 10 } })
      pageNo += 1
      y = 30
    }
    doc.rect(left, y, tableWidth, 20).fill(ZEBRA)
    doc.font('Helvetica-Bold').fontSize(8).fillColor(BLACK)
    doc.text(`Total (excluding cancelled): ${money(total)}`, left + PAD, y + 6, { width: tableWidth - PAD * 2, align: 'right', lineBreak: false })
  }

  footer()
  doc.end()
}
