import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'

const SPLASH_MS = 5000
let shown = false // once per app launch

// Phone app only: a full-screen logo + loading bar for 5 seconds while the
// app (sign-in check, first screen) loads underneath. When the time is up and
// the app is ready, it fades away and reveals it.
export default function AppSplash() {
  const { loading } = useAuth()
  const [timeUp, setTimeUp] = useState(false)
  const [gone, setGone] = useState(shown)
  const [fillBar, setFillBar] = useState(false)

  useEffect(() => {
    if (gone) return undefined
    const start = requestAnimationFrame(() => setFillBar(true))
    const t = setTimeout(() => setTimeUp(true), SPLASH_MS)
    return () => {
      cancelAnimationFrame(start)
      clearTimeout(t)
    }
  }, [gone])

  const leaving = timeUp && !loading

  useEffect(() => {
    if (!leaving) return undefined
    const t = setTimeout(() => {
      shown = true
      setGone(true)
    }, 500)
    return () => clearTimeout(t)
  }, [leaving])

  if (gone) return null

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#030303',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 36,
        opacity: leaving ? 0 : 1,
        transition: 'opacity 0.5s ease',
        pointerEvents: leaving ? 'none' : 'auto',
      }}
    >
      <img src="/images/brand/logo.png" alt="" style={{ width: 150, height: 150, objectFit: 'contain' }} />
      <div style={{ width: 180, height: 4, borderRadius: 4, background: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: fillBar ? '100%' : '0%',
            background: '#c9a227',
            borderRadius: 4,
            transition: `width ${SPLASH_MS}ms linear`,
          }}
        />
      </div>
    </div>
  )
}
