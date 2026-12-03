import { IS_APP } from './appMode'

// App only: tag every table cell with its column heading so app-mode.css can
// show each row as a labelled card (no sideways scrolling). Runs on any table
// that appears now or later (pages render after data loads).
function label(table) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim())
  if (!heads.length) return
  table.classList.add('app-table')
  table.querySelectorAll('tbody tr').forEach((tr) => {
    ;[...tr.children].forEach((td, i) => {
      if (td.colSpan > 1) return
      if (heads[i] && td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i])
    })
  })
}

export function startAppTables() {
  if (!IS_APP || typeof document === 'undefined') return
  let queued = false
  const run = () => {
    queued = false
    document.querySelectorAll('main table').forEach(label)
  }
  new MutationObserver(() => {
    if (!queued) {
      queued = true
      requestAnimationFrame(run)
    }
  }).observe(document.body, { childList: true, subtree: true })
  run()
}
