import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'

import authRoutes from './routes/auth.js'
import vehicleRoutes from './routes/vehicles.js'
import bookingRoutes from './routes/bookings.js'
import enquiryRoutes from './routes/enquiries.js'
import adminRoutes from './routes/admin.js'
import permissionsRoutes from './routes/permissions.js'
import reviewRoutes from './routes/reviews.js'
import notificationRoutes from './routes/notifications.js'
import stripeWebhookRoutes from './routes/stripeWebhook.js'
import couponRoutes from './routes/coupons.js'
import bannerRoutes from './routes/banner.js'
import subscriberRoutes from './routes/subscribers.js'
import referralRoutes from './routes/referrals.js'
import blogRoutes from './routes/blog.js'
import pushRoutes from './routes/push.js'
import { apiLimiter } from './middleware/rateLimit.js'

dotenv.config()

const app = express()

// Fail fast on a weak/missing signing secret rather than running insecurely.
if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set.')
  process.exit(1)
}
if (process.env.JWT_SECRET.length < 32) {
  console.warn('WARNING: JWT_SECRET is short — use a random string of at least 32 characters.')
}

// Behind Hostinger's proxy: use the real client IP (needed for rate limits)
// and don't advertise the framework.
app.set('trust proxy', 1)
app.disable('x-powered-by')

// Standard security headers for every API response.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()')
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  if (!req.path.startsWith('/api/blog') && !req.path.startsWith('/api/vehicles')) {
    res.setHeader('Cache-Control', 'no-store')
  }
  next()
})
const PORT = process.env.PORT || 5050

// Accepts CLIENT_URL from the environment plus every known real domain
// variant (www vs non-www, http vs https) and localhost for dev — a single
// fixed origin was silently rejecting requests from whichever variant
// wasn't the exact configured one, which is the most likely cause of the
// intermittent "failed to fetch" errors reported on the live site (a
// request from a mismatched origin fails at the browser level with no
// useful error, so it looks random from the user's side).
const ALLOWED_ORIGINS = [
  process.env.CLIENT_URL,
  'https://blackstonechauffeur.co.nz',
  'https://www.blackstonechauffeur.co.nz',
  'http://blackstonechauffeur.co.nz',
  'http://www.blackstonechauffeur.co.nz',
  'http://localhost:5173',
  // The phone app (Capacitor) loads from these local origins:
  // Android = https://localhost, iOS = capacitor://localhost
  'https://localhost',
  'capacitor://localhost',
].filter(Boolean)

app.use(
  cors({
    origin(origin, callback) {
      // No Origin header (curl, health checks, server-to-server) — allow.
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true)
      console.warn(`[cors] Rejected request from unrecognised origin: ${origin}`)
      callback(new Error('Not allowed by CORS'))
    },
  }),
)

// Stripe webhook needs the raw body — must be mounted BEFORE express.json()
app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhookRoutes)

app.use(express.json({ limit: '200kb' }))
app.use('/api', apiLimiter)

app.get('/api/health', (req, res) => res.json({ status: 'ok', build: '2026-12-30-parser-v3' }))

app.use('/api/auth', authRoutes)
app.use('/api/vehicles', vehicleRoutes)
app.use('/api/bookings', bookingRoutes)
app.use('/api/enquiries', enquiryRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/permissions', permissionsRoutes)
app.use('/api/reviews', reviewRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/coupons', couponRoutes)
app.use('/api/banner', bannerRoutes)
app.use('/api/subscribers', subscriberRoutes)
app.use('/api/referrals', referralRoutes)
app.use('/api/blog', blogRoutes)
app.use('/api/push', pushRoutes)

app.use((req, res) => {
  res.status(404).json({ message: 'Not found' })
})

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ message: 'Internal server error' })
})

app.listen(PORT, () => {
  console.log(`BlackStone Chauffeur API running on port ${PORT}`)
})
