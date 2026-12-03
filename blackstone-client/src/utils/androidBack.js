import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { IS_NATIVE } from './appMode'

// Phone back button / swipe-back: go to the previous screen inside the app and
// only close the app when you're already on a main tab. Without this Android
// closes the app on every back press.
export function useAndroidBack(rootPaths) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const state = useRef({ pathname, rootPaths })
  state.current = { pathname, rootPaths }

  useEffect(() => {
    if (!IS_NATIVE) return undefined
    const App = window.Capacitor?.Plugins?.App
    if (!App) return undefined
    let handle
    Promise.resolve(
      App.addListener('backButton', () => {
        const { pathname: here, rootPaths: roots } = state.current
        if (roots.includes(here)) App.exitApp()
        else navigate(-1)
      }),
    ).then((h) => {
      handle = h
    })
    return () => {
      handle?.remove?.()
    }
  }, [navigate])
}
