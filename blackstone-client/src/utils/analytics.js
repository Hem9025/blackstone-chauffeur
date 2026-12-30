import { IS_APP } from './appMode'

// Thin wrapper around gtag so events never throw (ad blockers can remove it).
// Events follow Google Analytics' standard lead names so the "Generate leads"
// report works: generate_lead -> qualify_lead -> close_convert_lead.
export function track(name, params = {}) {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', name, { platform: IS_APP ? 'app' : 'web', ...params })
    }
  } catch {
    // ignore — analytics must never break the page
  }
}

// Marks every hit as coming from the phone app or the website.
export function initAnalytics() {
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('set', 'user_properties', { platform: IS_APP ? 'app' : 'web' })
    }
  } catch {
    // ignore
  }
}

// One delegated listener: phone-number and WhatsApp taps anywhere on the site.
export function startClickTracking() {
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest?.('a[href]')
      if (!a) return
      const href = a.getAttribute('href') || ''
      if (href.startsWith('tel:')) track('generate_lead', { method: 'phone_call', page_path: window.location.pathname })
      else if (/wa\.me|whatsapp/i.test(href)) track('generate_lead', { method: 'whatsapp', page_path: window.location.pathname })
      else if (href.startsWith('mailto:')) track('generate_lead', { method: 'email_click', page_path: window.location.pathname })
    },
    true,
  )
}
