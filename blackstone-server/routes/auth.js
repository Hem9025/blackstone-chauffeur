import { Router } from 'express'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { query } from '../db/index.js'
import authCheck from '../middleware/authCheck.js'
import { sendMail } from '../emails/mailer.js'
import { driverPendingTemplate } from '../emails/templates/driverPending.js'
import { passwordResetTemplate } from '../emails/templates/passwordReset.js'
import { loginLimiter, forgotPasswordLimiter, registerLimiter, resetPasswordLimiter, sensitiveLimiter } from '../middleware/rateLimit.js'

const router = Router()

function hashToken(t) {
  return crypto.createHash('sha256').update(String(t)).digest('hex')
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '7d', algorithm: 'HS256' },
  )
}

// Public self-registration only ever creates a customer or a (pending)
// driver — provider/admin/second_admin accounts must be created by an admin
// via POST /api/admin/users, which is authenticated and role-gated. Without
// this allowlist, a request straight to this endpoint (bypassing the
// register form, which always sends role: 'customer') could hand out any
// role — including 'admin' — with an active status and a signed token.
const SELF_REGISTER_ROLES = ['customer', 'driver']

// POST /api/auth/register
router.post('/register', registerLimiter, async (req, res) => {
  const { name, password, phone, role } = req.body || {}
  const email = String(req.body?.email || '').trim().toLowerCase()

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'name, email, and password are required' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: 'Please enter a valid email address' })
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({ message: 'Password must be 8 to 72 characters' })
  }

  const resolvedRole = SELF_REGISTER_ROLES.includes(role) ? role : 'customer'

  try {
    const existing = await query('SELECT id FROM users WHERE email = ?', [email])
    if (existing.rows.length) {
      return res.status(409).json({ message: 'Email already registered' })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const status = resolvedRole === 'driver' ? 'pending' : 'active'

    const inserted = await query(
      `INSERT INTO users (name, email, password_hash, phone, role, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, email, passwordHash, phone, resolvedRole, status],
    )
    const { rows } = await query(
      'SELECT id, name, email, phone, role, status FROM users WHERE id = ?',
      [inserted.insertId],
    )

    const user = rows[0]
    const token = signToken(user)

    if (resolvedRole === 'driver') {
      sendMail({
        to: email,
        subject: 'Application received — BlackStone Chauffeur',
        html: driverPendingTemplate({ name }),
      }).catch((err) => console.error('Failed to send driver-pending email', err))
    }

    res.status(201).json({ token, user })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Registration failed' })
  }
})

// POST /api/auth/login — rate-limited (see middleware/rateLimit.js): this
// route had no protection at all against repeated password guessing against
// a known email before this.
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {}

  if (!email || !password) {
    return res.status(400).json({ message: 'email and password are required' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE email = ?', [email])
    const user = rows[0]

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ message: 'Invalid email or password' })
    }

    // 'inactive' = admin has deactivated this account (see PATCH
    // /admin/users/:id/status) without deleting it or its booking history —
    // rejected here rather than just in the client, so a deactivated user
    // can't call the API directly with a still-valid password. 'pending'
    // (driver awaiting approval) still logs in — the client sends them to a
    // waiting page instead of blocking here, since that's an expected,
    // temporary state rather than a lockout.
    if (user.status === 'inactive') {
      return res.status(403).json({ message: 'This account has been deactivated. Contact an admin for access.' })
    }

    const token = signToken(user)
    const { password_hash, ...safeUser } = user

    res.json({ token, user: safeUser })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Login failed' })
  }
})

// GET /api/auth/me
router.get('/me', authCheck, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT id, name, email, phone, role, status, created_at FROM users WHERE id = ?',
      [req.user.id],
    )
    if (!rows.length) return res.status(404).json({ message: 'User not found' })
    res.json(rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to load user' })
  }
})

// PATCH /api/auth/me — update your own profile (name, phone only; email and
// role are intentionally not editable here).
router.patch('/me', authCheck, async (req, res) => {
  const { name, phone } = req.body || {}
  if (!name) {
    return res.status(400).json({ message: 'name is required' })
  }

  try {
    await query('UPDATE users SET name = ?, phone = ? WHERE id = ?', [name, phone || null, req.user.id])
    const { rows } = await query(
      'SELECT id, name, email, phone, role, status, created_at FROM users WHERE id = ?',
      [req.user.id],
    )
    res.json(rows[0])
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to update profile' })
  }
})

// PATCH /api/auth/password — change your own password
router.patch('/password', authCheck, sensitiveLimiter, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {}
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: 'currentPassword and newPassword are required' })
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
    return res.status(400).json({ message: 'New password must be 8 to 72 characters' })
  }

  try {
    const { rows } = await query('SELECT password_hash FROM users WHERE id = ?', [req.user.id])
    if (!rows.length) return res.status(404).json({ message: 'User not found' })

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash)
    if (!valid) return res.status(401).json({ message: 'Current password is incorrect' })

    const newHash = await bcrypt.hash(newPassword, 12)
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id])

    res.json({ message: 'Password updated' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to update password' })
  }
})

// POST /api/auth/delete-account — a user deletes their own account (required
// by the App Store / Play Store). Needs the current password. The account is
// anonymised rather than the row removed: bookings, payments and provider
// invoices reference users by id and must stay for the business's records, but
// the person's name, email, phone and login are wiped and they can no longer
// sign in. Admin accounts can't self-delete (an admin removes those), and
// anyone with a ride still in progress must finish or cancel it first.
router.post('/delete-account', authCheck, sensitiveLimiter, async (req, res) => {
  const { password } = req.body || {}
  if (!password) return res.status(400).json({ message: 'Please enter your password to confirm' })

  try {
    const { rows } = await query('SELECT id, role, password_hash FROM users WHERE id = ?', [req.user.id])
    if (!rows.length) return res.status(404).json({ message: 'User not found' })
    const user = rows[0]

    if (['admin', 'second_admin'].includes(user.role)) {
      return res.status(403).json({ message: 'Admin accounts must be removed by the main administrator' })
    }

    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) return res.status(401).json({ message: 'Password is incorrect' })

    const { rows: active } = await query(
      `SELECT COUNT(*) AS count FROM bookings
       WHERE (customer_id = ? OR driver_id = ?)
         AND booking_status NOT IN ('completed', 'archived', 'cancelled')`,
      [user.id, user.id],
    )
    if (Number(active[0].count) > 0) {
      return res.status(409).json({
        message: 'You have upcoming rides. Please cancel or complete them before deleting your account.',
      })
    }

    const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10)
    await query('DELETE FROM push_subscriptions WHERE user_id = ?', [user.id])
    await query('DELETE FROM notifications WHERE user_id = ?', [user.id])
    await query(
      `UPDATE users
       SET name = 'Deleted user', email = ?, phone = NULL, password_hash = ?,
           status = 'inactive', reset_token = NULL, reset_token_expires = NULL
       WHERE id = ?`,
      [`deleted-${user.id}-${Date.now()}@deleted.invalid`, randomHash, user.id],
    )

    res.json({ message: 'Your account has been deleted' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to delete account' })
  }
})

// POST /api/auth/forgot-password — always responds with the same generic
// message whether or not the email is registered, so this can't be used to
// probe which emails have an account. If it *is* registered, fires off a
// reset email with a one-hour-lived token (fire-and-forget, like every
// other transactional email in this app — a slow/failed send shouldn't
// hold up or fail the request).
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body || {}
  if (!email) {
    return res.status(400).json({ message: 'email is required' })
  }

  const genericMessage = { message: "If that email is registered, we've sent a password reset link." }

  try {
    const { rows } = await query('SELECT id, name, email FROM users WHERE email = ?', [email])
    if (!rows.length) {
      return res.json(genericMessage)
    }
    const user = rows[0]

    const token = crypto.randomBytes(32).toString('hex')
    const expires = new Date(Date.now() + 60 * 60 * 1000) // 1 hour

    // Only a hash of the token is stored, so a database leak can't be used to
    // reset passwords; the plain token only ever exists in the emailed link.
    await query('UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?', [hashToken(token), expires, user.id])

    const resetUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${token}`
    sendMail({
      to: user.email,
      subject: 'Reset your password — BlackStone Chauffeur',
      html: passwordResetTemplate({ name: user.name, resetUrl }),
    }).catch((err) => console.error('Failed to send password-reset email', err))

    res.json(genericMessage)
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to process request' })
  }
})

// POST /api/auth/reset-password — completes the reset started above. Token
// is single-use (cleared as soon as it's redeemed) and time-limited
// (checked against reset_token_expires in the same query, so an expired
// token behaves identically to an invalid one).
router.post('/reset-password', resetPasswordLimiter, async (req, res) => {
  const { token, newPassword } = req.body || {}
  if (!token || !newPassword) {
    return res.status(400).json({ message: 'token and newPassword are required' })
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) {
    return res.status(400).json({ message: 'New password must be 8 to 72 characters' })
  }

  try {
    const { rows } = await query(
      'SELECT id FROM users WHERE reset_token = ? AND reset_token_expires > NOW()',
      [hashToken(token)],
    )
    if (!rows.length) {
      return res.status(400).json({ message: 'This reset link is invalid or has expired. Please request a new one.' })
    }

    const newHash = await bcrypt.hash(newPassword, 12)
    await query(
      'UPDATE users SET password_hash = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?',
      [newHash, rows[0].id],
    )

    res.json({ message: 'Password reset — you can now log in with your new password.' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Failed to reset password' })
  }
})

export default router
