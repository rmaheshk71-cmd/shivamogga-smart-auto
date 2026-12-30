import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { KeyRound, RefreshCw, Shield, UserPlus } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import api, { getApiError } from '../../api/client'

const DEMO_STAFF_AND_DRIVER = [
  {
    label: 'Commissioner / Senior Admin',
    email: 'admin@shivamoggapolice.gov.in',
    pass: 'admin123',
    badge: 'COMMISSIONER',
  },
  {
    label: 'Traffic Police Inspector',
    email: 'inspector.devaraj@shivamoggapolice.gov.in',
    pass: 'officer123',
    badge: 'OFFICER',
  },
  {
    label: 'Auto Driver (Ramesh • KA-14-A-4821)',
    email: 'ramesh.driver@auto.in',
    pass: 'driver123',
    badge: 'DRIVER',
  },
]

const DEMO_PASSENGERS = [
  {
    label: 'Ananya Rao (Completed Prepaid Ride)',
    email: 'ananya.passenger@citizen.in',
    pass: 'passenger123',
    phone: '+91-9900112233',
    badge: 'PASSENGER',
  },
  {
    label: 'Deepa Hegde (Priority Queue + Complaint)',
    email: 'deepa.passenger@citizen.in',
    pass: 'passenger123',
    phone: '+91-9845501122',
    badge: 'PASSENGER',
  },
  {
    label: 'Harish Kumar (Active Prepaid Ride + Queue)',
    email: 'harish.passenger@citizen.in',
    pass: 'passenger123',
    phone: '+91-9845503344',
    badge: 'PASSENGER',
  },
  {
    label: 'Lakshmi N. (Dispatched Queue Pass)',
    email: 'lakshmi.passenger@citizen.in',
    pass: 'passenger123',
    phone: '+91-9845507788',
    badge: 'PASSENGER',
  },
  {
    label: 'Kavya Murthy (Passenger)',
    email: 'kavya.citizen@shivamogga.in',
    pass: 'passenger123',
    phone: '9845123401',
    badge: 'PASSENGER',
  },
  {
    label: 'Prashanth Shetty (Passenger)',
    email: 'prashanth.citizen@shivamogga.in',
    pass: 'passenger123',
    phone: '9845123402',
    badge: 'PASSENGER',
  },
  {
    label: 'Meena Kumari (Passenger)',
    email: 'meena.citizen@shivamogga.in',
    pass: 'passenger123',
    phone: '9845123403',
    badge: 'PASSENGER',
  },
  {
    label: 'Darshan Gowda (Passenger)',
    email: 'darshan.citizen@shivamogga.in',
    pass: 'passenger123',
    phone: '9845123404',
    badge: 'PASSENGER',
  },
]

const SIGNUP_MOCK_PASSENGERS = [
  {
    name: 'Rohit Nair',
    phone: '9845123405',
    email: 'rohit.new@shivamogga.in',
    password: 'passenger123',
  },
  {
    name: 'Sneha Bhat',
    phone: '9845123406',
    email: 'sneha.new@shivamogga.in',
    password: 'passenger123',
  },
  {
    name: 'Vivek Hegde',
    phone: '9845123407',
    email: 'vivek.new@shivamogga.in',
    password: 'passenger123',
  },
  {
    name: 'Pooja Kulkarni',
    phone: '9845123408',
    email: 'pooja.new@shivamogga.in',
    password: 'passenger123',
  },
]

export default function LoginPage() {
  const { login, setSession } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mode, setMode] = useState('login') // login or signup
  const [email, setEmail] = useState('inspector.devaraj@shivamoggapolice.gov.in')
  const [password, setPassword] = useState('officer123')
  const [signup, setSignup] = useState({ name: '', phone: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [apiOnline, setApiOnline] = useState(null) // null | true | false
  const [recentSignups, setRecentSignups] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('smg_recent_signups') || '[]')
    } catch {
      return []
    }
  })

  const checkHealth = () => {
    setApiOnline(null)
    api
      .get('/health', { timeout: 4000 })
      .then(() => setApiOnline(true))
      .catch(() => setApiOnline(false))
  }

  useEffect(() => {
    checkHealth()
  }, [])

  const redirectByRole = (user) => {
    const from = location.state?.from?.pathname
    if (from) return navigate(from, { replace: true })
    if (user.role === 'ADMIN') return navigate('/admin/dashboard', { replace: true })
    if (user.role === 'OFFICER') return navigate('/police/inspection', { replace: true })
    if (user.role === 'DRIVER') return navigate('/driver/routes', { replace: true })
    return navigate('/my-passes', { replace: true })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const user = await login(email, password)
      redirectByRole(user)
    } catch (err) {
      setError(getApiError(err, 'Invalid credentials'))
    } finally {
      setLoading(false)
    }
  }

  const handlePassengerSignup = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await api.post('/auth/register-passenger', signup)
      try {
        const entry = {
          label: `${signup.name} (Signed Up)`,
          email: signup.email.trim().toLowerCase(),
          pass: signup.password,
          phone: signup.phone,
          badge: 'PASSENGER',
        }
        const merged = [entry, ...recentSignups.filter((x) => x.email !== entry.email)].slice(0, 6)
        localStorage.setItem('smg_recent_signups', JSON.stringify(merged))
        setRecentSignups(merged)
      } catch {
        // ignore storage errors
      }
      setSession(res.data.access_token, res.data.user)
      redirectByRole(res.data.user)
    } catch (err) {
      setError(getApiError(err, 'Sign up failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-md mx-auto mt-6 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-navy-900 text-amber-400 flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Role-Based Portal Sign In</h1>
          <p className="text-xs text-slate-500">
            Officers, Admins, Auto Drivers &amp; Passengers (Citizens)
          </p>
          <div className="flex items-center justify-center gap-2 pt-0.5">
            {apiOnline === true && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                ● Backend Connected (Port 8000)
              </span>
            )}
            {apiOnline === false && (
              <button
                type="button"
                onClick={checkHealth}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[10px] font-bold hover:bg-red-100"
              >
                <RefreshCw className="w-3 h-3" />
                Backend Offline (Port 8000) — Retry
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('login')
              setError('')
            }}
            className={`py-1.5 rounded-lg text-xs font-bold transition ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup')
              setError('')
            }}
            className={`py-1.5 rounded-lg text-xs font-bold transition ${
              mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Passenger Sign Up
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-navy-900 hover:bg-slate-800 text-white font-bold text-sm transition disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Quick-fill Mock Credentials inside Passenger Sign Up */}
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                Mock Passenger Profiles (1-Click Auto-Fill Sign Up)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SIGNUP_MOCK_PASSENGERS.map((mock) => (
                  <button
                    key={mock.email}
                    type="button"
                    onClick={() => {
                      setSignup(mock)
                      setError('')
                    }}
                    className="text-left p-2 rounded-lg bg-white border border-emerald-200 hover:border-emerald-500 transition"
                  >
                    <div className="text-[11px] font-bold text-slate-900 truncate">{mock.name}</div>
                    <div className="text-[10px] font-mono text-emerald-800 truncate">
                      {mock.phone} • pass: {mock.password}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handlePassengerSignup} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={signup.name}
                onChange={(e) => setSignup({ ...signup, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Mobile Phone (+91-...)"
                value={signup.phone}
                onChange={(e) => setSignup({ ...signup, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={signup.email}
                onChange={(e) => setSignup({ ...signup, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                placeholder="Create Password"
                value={signup.password}
                onChange={(e) => setSignup({ ...signup, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {loading ? 'Creating Account...' : 'Create Passenger Account'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Demo Accounts Quick-Fill */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
          <KeyRound className="w-4 h-4" />
          Demo Accounts (1-Click Fill)
        </div>
        <div className="space-y-2">
          {DEMO_STAFF_AND_DRIVER.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => {
                setMode('login')
                setEmail(acc.email)
                setPassword(acc.pass)
              }}
              className="w-full text-left p-2.5 rounded-xl bg-white border border-amber-200 hover:border-amber-400 transition flex items-center justify-between gap-2"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">{acc.label}</div>
                <div className="text-[11px] font-mono text-slate-600">
                  {acc.email} / {acc.pass}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                {acc.badge}
              </span>
            </button>
          ))}
        </div>

        <div className="pt-1 border-t border-amber-200/80 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
            Passenger Accounts (1-Click Sign In Fill)
          </div>
          <div className="grid gap-2">
            {[...recentSignups, ...DEMO_PASSENGERS].map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setMode('login')
                  setEmail(acc.email)
                  setPassword(acc.pass)
                }}
                className="w-full text-left p-2.5 rounded-xl bg-white border border-emerald-200 hover:border-emerald-500 transition flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">{acc.label}</div>
                  <div className="text-[11px] font-mono text-slate-600">
                    {acc.email} / {acc.pass} ({acc.phone})
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                  {acc.badge}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
