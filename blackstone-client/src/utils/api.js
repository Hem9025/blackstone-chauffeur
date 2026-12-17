// Thin fetch wrapper shared by every API call in the app, plus one grouped
// export per backend route file (auth, bookings, vehicles, ...) below. Each
// export is a one-line mapping from a JS method name to an HTTP call — look
// here first when wiring a new UI action to the server, rather than calling
// fetch() directly from a component.
import { IS_APP } from './appMode'
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5050/api'

function getToken() {
  return localStorage.getItem('bc_token')
}

// `auth: false` is opt-out, not opt-in — most routes require a logged-in
// user, so the default is to attach whatever token is in localStorage (if
// any) and let the server's own authCheck middleware decide whether that
// route actually needs one. Explicitly public routes (login, register,
// forgot-password, GET vehicles) pass `{ auth: false }` purely so a stale
// invalid token already in storage can never cause a public request to be
// wrongly rejected as unauthenticated.
async function request(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const finalHeaders = { 'Content-Type': 'application/json', ...headers }
  // Lets the server tell app bookings from website bookings.
  if (IS_APP) finalHeaders['X-Client'] = 'app'

  if (auth) {
    const token = getToken()
    if (token) finalHeaders.Authorization = `Bearer ${token}`
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: finalHeaders,
    body: body ? JSON.stringify(body) : undefined,
  })

  const contentType = res.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await res.json() : null

  if (!res.ok) {
    const message = data?.message || res.statusText
    throw new Error(message)
  }

  return data
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
}

export const auth = {
  register: (payload) => api.post('/auth/register', payload, { auth: false }),
  login: (payload) => api.post('/auth/login', payload, { auth: false }),
  me: () => api.get('/auth/me'),
  updateProfile: (payload) => api.patch('/auth/me', payload),
  changePassword: (payload) => api.patch('/auth/password', payload),
  deleteAccount: (password) => api.post('/auth/delete-account', { password }),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }, { auth: false }),
  resetPassword: (payload) => api.post('/auth/reset-password', payload, { auth: false }),
}

export const vehicles = {
  list: () => api.get('/vehicles', { auth: false }),
  create: (payload) => api.post('/vehicles', payload),
  update: (id, payload) => api.patch(`/vehicles/${id}`, payload),
  remove: (id) => api.delete(`/vehicles/${id}`),
}

export const bookings = {
  create: (payload) => api.post('/bookings', payload),
  createProvider: (payload) => api.post('/bookings/provider', payload),
  // Guest checkout — no login required. Server quietly resolves/creates the
  // account from the name/email/phone in the payload (see routes/bookings.js
  // POST /guest) and returns a token when it's a brand-new account.
  createGuest: (payload) => api.post('/bookings/guest', payload),
  parseWhatsapp: (text) => api.post('/bookings/parse-whatsapp', { text }),
  confirm: (payload) => api.post('/bookings/confirm', payload),
  // Guest counterpart to confirm() — used when createGuest() didn't return a
  // token (the guest's email matched an existing account, so no auto-login
  // happened; see routes/bookings.js POST /guest/confirm).
  confirmGuest: (payload) => api.post('/bookings/guest/confirm', payload),
  my: (query = '') => api.get(`/bookings/my${query}`),
  all: (query = '') => api.get(`/bookings/all${query}`),
  updateDetails: (id, payload) => api.patch(`/bookings/${id}`, payload),
  assignDriver: (id, driverId, driverPrice) => api.patch(`/bookings/${id}/assign-driver`, { driverId, driverPrice }),
  drivers: () => api.get('/bookings/drivers'),
  providers: () => api.get('/bookings/providers'),
  updateStatus: (id, status) => api.patch(`/bookings/${id}/status`, { status }),
  setBookingStatus: (id, status) => api.patch(`/bookings/${id}/booking-status`, { status }),
  setPaymentStatus: (id, status) => api.patch(`/bookings/${id}/payment-status`, { status }),
  cancel: (id) => api.patch(`/bookings/${id}/cancel`),
  remove: (id) => api.delete(`/bookings/${id}`),
  driver: (query = '') => api.get(`/bookings/driver${query}`),
  downloadDriverReport: (query = '') => downloadFile(`/bookings/driver/report${query}`, 'my-rides.pdf'),
  downloadDriverCsv: (query = '') => downloadFile(`/bookings/driver/report-csv${query}`, 'my-rides.csv'),
  downloadInvoice: (id) => downloadFile(`/bookings/${id}/invoice`, `invoice-${id}.pdf`),
  downloadMyReport: (query = '') => downloadFile(`/bookings/my/report${query}`, 'my-bookings.pdf'),
  downloadMyCsv: (query = '') => downloadFile(`/bookings/my/report-csv${query}`, 'my-bookings.csv'),
  downloadAllCsv: (query = '') => downloadFile(`/bookings/all/report-csv${query}`, 'all-bookings.csv'),
  downloadAllReport: (query = '') => downloadFile(`/bookings/all/report${query}`, 'all-bookings.pdf'),
  downloadPersonReport: (role, id, name, query = '') => downloadFile(`/bookings/person/${role}/${id}/report${query}`, `${slugify(name)}-${role}-report.pdf`),
  downloadPersonCsv: (role, id, name, query = '') => downloadFile(`/bookings/person/${role}/${id}/report-csv${query}`, `${slugify(name)}-${role}-report.csv`),
}

function slugify(name) {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
  return slug || 'report'
}

// Fetches a protected binary (PDF) endpoint with the auth header attached —
// a plain <a href> can't send an Authorization header, so this fetches the
// file as a blob and triggers the browser's save dialog manually.
async function downloadFile(path, filename) {
  const token = getToken()
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.message || 'Download failed')
  }
  const blob = await res.blob()

  // Inside the installed phone app a WebView can't save a blob via a link, so
  // write the file to the device and open the share sheet (Save to Files, email,
  // WhatsApp...). Uses the Capacitor Filesystem + Share plugins.
  const cap = window.Capacitor
  if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem && cap.Plugins?.Share) {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    const saved = await cap.Plugins.Filesystem.writeFile({ path: filename, data: base64, directory: 'CACHE' })
    await cap.Plugins.Share.share({ title: filename, url: saved.uri, dialogTitle: 'Save or share' })
    return
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export const enquiries = {
  submit: (payload) => api.post('/enquiries', payload, { auth: false }),
}

export const reviews = {
  get: () => api.get('/reviews', { auth: false }),
}

export const notifications = {
  list: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
}

export const push = {
  publicKey: () => api.get('/push/public-key', { auth: false }),
  subscribe: (subscription) => api.post('/push/subscribe', subscription),
  unsubscribe: (endpoint) => api.post('/push/unsubscribe', { endpoint }),
}

export const admin = {
  users: () => api.get('/admin/users'),
  createUser: (payload) => api.post('/admin/users', payload),
  approveUser: (id) => api.patch(`/admin/users/${id}/approve`),
  setUserStatus: (id, status) => api.patch(`/admin/users/${id}/status`, { status }),
  deleteUser: (id) => api.delete(`/admin/users/${id}`),
  changeRole: (id, role) => api.patch(`/admin/users/${id}/role`, { role }),
  vehicles: () => api.get('/admin/vehicles'),
  overview: () => api.get('/admin/overview'),
  stats: (role, userId) => api.get(`/admin/stats?role=${role}${userId ? `&user_id=${userId}` : ''}`),
  providerPayments: (providerId) => api.get(`/admin/provider-payments/${providerId}`),
  setProviderPayment: (payload) => api.patch('/admin/provider-payments', payload),
}

export const coupons = {
  // Live discount preview before booking submission — never trusted as the
  // final charged amount (see routes/bookings.js), just shown to the
  // customer so they know what to expect before paying.
  validate: (code, fare) => api.post('/coupons/validate', { code, fare }),
  list: () => api.get('/coupons'),
  create: (payload) => api.post('/coupons', payload),
  update: (id, payload) => api.patch(`/coupons/${id}`, payload),
  remove: (id) => api.delete(`/coupons/${id}`),
}

export const subscribers = {
  subscribe: (payload) => api.post('/subscribers', payload, { auth: false }),
  list: () => api.get('/subscribers'),
  remove: (id) => api.delete(`/subscribers/${id}`),
  downloadCsv: () => downloadFile('/subscribers/csv', 'subscribers.csv'),
}

export const referrals = {
  me: () => api.get('/referrals/me'),
}

export const blog = {
  list: () => api.get('/blog', { auth: false }),
  get: (slug) => api.get(`/blog/${slug}`, { auth: false }),
  trackView: (slug) => api.post(`/blog/${slug}/view`, {}, { auth: false }),
  adminList: () => api.get('/blog/admin'),
  adminGet: (id) => api.get(`/blog/admin/${id}`),
  create: (payload) => api.post('/blog', payload),
  update: (id, payload) => api.patch(`/blog/${id}`, payload),
  remove: (id) => api.delete(`/blog/${id}`),
}

export const banner = {
  get: () => api.get('/banner', { auth: false }),
  update: (payload) => api.patch('/banner', payload),
}

export const permissions = {
  get: () => api.get('/permissions'),
  update: (payload) => api.patch('/permissions', payload),
  listUsers: () => api.get('/permissions/users'),
  updateUser: (id, payload) => api.patch(`/permissions/users/${id}`, payload),
  resetUser: (id) => api.delete(`/permissions/users/${id}`),
}

export { getToken }
