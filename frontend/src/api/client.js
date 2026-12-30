import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_BASE || ''

const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 12000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smg_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function getApiError(err, fallback = 'Request failed') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join(', ')
  if (err?.code === 'ECONNABORTED') {
    return 'Request timed out after 12s while waiting for backend (port 8000). Check the backend terminal for errors or SQLite locks.'
  }
  if (err?.response?.status === 500) {
    if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
      return `Backend error (500): ${err.response.data.slice(0, 120)}`
    }
    return 'Backend server is not reachable on port 8000 (ECONNREFUSED). Keep uvicorn running in Terminal 1.'
  }
  if (err?.message === 'Network Error') {
    return 'Network Error: Cannot reach frontend/backend server.'
  }
  return err?.message || fallback
}

export default api
