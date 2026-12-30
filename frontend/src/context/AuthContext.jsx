import React, { createContext, useContext, useEffect, useState } from 'react'
import api from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('smg_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const token = localStorage.getItem('smg_token')
    if (token && !user) {
      setLoading(true)
      api
        .get('/auth/me')
        .then((res) => {
          setUser(res.data)
          localStorage.setItem('smg_user', JSON.stringify(res.data))
        })
        .catch(() => {
          localStorage.removeItem('smg_token')
          localStorage.removeItem('smg_user')
          setUser(null)
        })
        .finally(() => setLoading(false))
    }
  }, [])

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password })
    localStorage.setItem('smg_token', res.data.access_token)
    localStorage.setItem('smg_user', JSON.stringify(res.data.user))
    setUser(res.data.user)
    return res.data.user
  }

  const setSession = (token, userObj) => {
    localStorage.setItem('smg_token', token)
    localStorage.setItem('smg_user', JSON.stringify(userObj))
    setUser(userObj)
  }

  const logout = () => {
    localStorage.removeItem('smg_token')
    localStorage.removeItem('smg_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setSession }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
