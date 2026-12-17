// HTTP header values can't contain characters outside Latin-1 — a title like
// "Jane Doe — Rides Fulfilled" (the em dash) made Node throw while setting
// Content-Disposition, so driver/provider downloads failed with a 500.
// Build a plain ASCII filename for the header instead.
export function safeFilename(title, ext) {
  const base = String(title || 'report')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80)
  return `${base || 'report'}.${ext}`
}
