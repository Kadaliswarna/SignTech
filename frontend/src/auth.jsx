import { createContext, useContext, useEffect, useState } from 'react'
import { api, clearToken, getToken, setToken } from './api.js'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!getToken())

  const refreshUser = async () => {
    if (!getToken()) {
      setUser(null)
      return null
    }
    const me = await api('/auth/me')
    setUser(me)
    return me
  }

  useEffect(() => {
    if (!getToken()) return
    refreshUser().catch(() => clearToken()).finally(() => setLoading(false))
  }, [])

  const finish = async (res, remember = true) => {
    setToken(res.token, remember)
    const me = await refreshUser()
    return me?.is_admin ? '/admin' : res.redirect
  }

  const login = async (b) => finish(await api('/auth/login', { method: 'POST', body: b }), Boolean(b.remember_me))
  const register = async (b) => finish(await api('/auth/register', { method: 'POST', body: b }), true)
  const logout = () => { clearToken(); setUser(null) }

  return (
    <Ctx.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </Ctx.Provider>
  )
}
