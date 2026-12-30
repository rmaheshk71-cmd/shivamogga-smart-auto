import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  Calculator,
  Car,
  ClipboardCheck,
  Crown,
  FileCheck2,
  History,
  Home,
  Languages,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  MessageSquareWarning,
  QrCode,
  Radio,
  Route,
  Shield,
  ShieldAlert,
  Ticket,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import api from '../api/client'
import AIAssistantWidget from './AIAssistantWidget'
import SOSButtonModal from './SOSButtonModal'

export default function Layout({ children }) {
  const { user, logout } = useAuth()
  const { lang, toggleLanguage, t } = useLanguage()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [notifOpen, setNotifOpen] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)

  useEffect(() => {
    if (user) {
      api
        .get('/analytics/notifications')
        .then((res) => setNotifications(res.data.filter((n) => n.channel === 'IN_APP')))
        .catch(() => {})
    } else {
      setNotifications([])
    }
  }, [user, location.pathname])

  const unreadCount = notifications.filter((n) => !n.is_read).length

  const markRead = async (id) => {
    try {
      await api.patch(`/analytics/notifications/${id}/read`)
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    } catch {
      // ignore
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const role = user?.role || 'PUBLIC'
  const isPublicOrPassenger = role === 'PUBLIC' || role === 'PASSENGER'
  const isDriver = role === 'DRIVER'
  const isOfficer = role === 'OFFICER'
  const isAdmin = role === 'ADMIN'

  // Role-specific navigation (only usable, role-relevant items)
  const navItems = isDriver
    ? [
        { to: '/driver/routes', label: 'Rides, OTP & Routes', icon: Route },
        { to: '/driver/register', label: 'My Auto & QR ID', icon: Car },
        { to: '/driver/permits', label: 'Night Permits', icon: Award },
      ]
    : isOfficer
    ? [
        { to: '/police/inspection', label: 'Field QR Inspection', icon: ClipboardCheck },
        { to: '/police/approvals', label: 'Approvals Queue', icon: FileCheck2 },
        { to: '/police/violations', label: 'Violations & SOS', icon: AlertTriangle },
      ]
    : isAdmin
    ? [
        { to: '/admin/dashboard', label: 'Command Overview', icon: BarChart3 },
        { to: '/admin/operations', label: 'Tariff & Stands (GIS)', icon: MapPin },
        { to: '/admin/qr-codes', label: 'QR Registry', icon: QrCode },
        { to: '/admin/system', label: 'Users & Audit Logs', icon: Users },
        { to: '/police/violations', label: 'SOS & Enforcement', icon: AlertTriangle },
      ]
    : [
        { to: '/', label: t('navHome'), icon: Home },
        { to: '/fare-calculator', label: 'Book Ride', icon: Calculator },
        { to: '/availability', label: 'Live Autos', icon: Radio },
        { to: '/queue', label: 'Stand Queue', icon: Ticket },
        { to: '/verify', label: 'Verify QR', icon: QrCode },
        { to: '/grievances', label: 'Grievance', icon: MessageSquareWarning },
        ...(user ? [{ to: '/my-passes', label: 'My Rides', icon: History }] : []),
      ]

  // Role-specific visual theme
  const theme = isDriver
    ? {
        canvas: 'bg-amber-50/30',
        header: 'bg-zinc-900 text-white border-b-2 border-amber-500',
        brandBox: 'bg-amber-500 text-zinc-950',
        brandTitle: 'Driver Partner Console',
        brandSub: 'KA-14 Auto Mobility • Live Dispatch & Routes',
        brandSubText: 'text-amber-300',
        activeNav: 'bg-amber-500 text-zinc-950 font-bold',
        inactiveNav: 'text-zinc-300 hover:bg-zinc-800 hover:text-white',
        homePath: '/driver/routes',
      }
    : isOfficer
    ? {
        canvas: 'bg-slate-50',
        header: 'bg-blue-950 text-white border-b border-blue-900',
        brandBox: 'bg-blue-600 text-white',
        brandTitle: 'Traffic Police Enforcement',
        brandSub: 'Field Inspector Unit • Shivamogga',
        brandSubText: 'text-blue-200',
        sidebar: 'bg-blue-950 text-blue-100 border-r border-blue-900',
        activeNav: 'bg-blue-600 text-white shadow-sm',
        inactiveNav: 'text-blue-100 hover:bg-blue-900',
        homePath: '/police/inspection',
      }
    : isAdmin
    ? {
        canvas: 'bg-slate-100/70',
        header: 'bg-slate-950 text-white border-b border-amber-500/40',
        brandBox: 'bg-amber-400 text-slate-950',
        brandTitle: 'Commissioner Command Center',
        brandSub: 'Shivamogga Traffic Police HQ • Executive Console',
        brandSubText: 'text-amber-300',
        sidebar: 'bg-slate-900 text-slate-200 border-r border-slate-800',
        activeNav: 'bg-amber-400 text-slate-950 font-bold shadow-sm',
        inactiveNav: 'text-slate-300 hover:bg-slate-800 hover:text-white',
        homePath: '/admin/dashboard',
      }
    : {
        canvas: 'bg-slate-50',
        header: 'bg-white text-slate-900 border-b border-emerald-100 shadow-sm',
        brandBox: 'bg-emerald-600 text-white',
        brandTitle: t('appName'),
        brandSub: t('appSub'),
        brandSubText: 'text-emerald-700',
        activeNav: 'bg-emerald-600 text-white shadow-sm',
        inactiveNav: 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800',
        homePath: '/',
      }

  const useSidebar = isOfficer || isAdmin

  return (
    <div className={`min-h-screen flex flex-col ${theme.canvas}`}>
      {/* Role-Themed Top Header */}
      <header className={`no-print sticky top-0 z-30 ${theme.header}`}>
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg hover:bg-black/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link to={theme.homePath} className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold shadow-sm ${theme.brandBox}`}
              >
                {isAdmin ? <Crown className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
              </div>
              <div>
                <div className="font-bold text-sm sm:text-base leading-tight">
                  {theme.brandTitle}
                </div>
                <div className={`text-[11px] font-medium hidden sm:block ${theme.brandSubText}`}>
                  {theme.brandSub}
                </div>
              </div>
            </Link>
          </div>

          {/* Inline Top Navigation for Passenger / Public and Driver */}
          {!useSidebar && (
            <nav className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon
                const active =
                  location.pathname === item.to ||
                  (item.to !== '/' && location.pathname.startsWith(item.to))
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      active ? theme.activeNav : theme.inactiveNav
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </nav>
          )}

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {isPublicOrPassenger && (
              <button
                type="button"
                onClick={() => setSosOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition"
                title="One-Tap Emergency SOS"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('sosButton')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => toggleLanguage()}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                isPublicOrPassenger
                  ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-amber-300'
              }`}
              title="Switch English / Kannada"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'en' ? 'ಕನ್ನಡ' : 'ENG'}
            </button>

            {user ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifOpen(!notifOpen)}
                    className={`relative p-2 rounded-lg transition ${
                      isPublicOrPassenger
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                    title="Notifications"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 p-3 z-50 max-h-96 overflow-y-auto">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                        <span className="font-semibold text-xs uppercase text-slate-500">
                          Notifications
                        </span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          Close
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <div className="text-xs text-slate-500 py-4 text-center">
                          No notifications yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {notifications.slice(0, 8).map((n) => (
                            <div
                              key={n.id}
                              onClick={() => markRead(n.id)}
                              className={`p-2.5 rounded-lg border text-xs cursor-pointer ${
                                n.is_read
                                  ? 'bg-slate-50 border-slate-100 text-slate-600'
                                  : 'bg-amber-50 border-amber-200 text-slate-900'
                              }`}
                            >
                              <div className="font-semibold">{n.title}</div>
                              <div className="mt-0.5">{n.message}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="hidden md:flex flex-col text-right">
                  <span className="text-xs font-semibold">{user.name}</span>
                  <span className={`text-[10px] font-bold ${theme.brandSubText}`}>
                    {user.role === 'ADMIN' ? 'COMMISSIONER' : user.role}
                    {user.badge_number ? ` • ${user.badge_number}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    isPublicOrPassenger
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('logoutBtn')}</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign In</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Nav Drawer for Topbar Modes */}
        {!useSidebar && mobileMenuOpen && (
          <div className="lg:hidden border-t border-black/10 px-4 py-2.5 flex flex-wrap gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const active =
                location.pathname === item.to ||
                (item.to !== '/' && location.pathname.startsWith(item.to))
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    active ? theme.activeNav : theme.inactiveNav
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </Link>
              )
            })}
          </div>
        )}
      </header>

      {/* Body */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex">
        {useSidebar && (
          <aside
            className={`no-print fixed lg:static inset-y-0 left-0 z-20 w-60 p-4 overflow-y-auto transition-transform lg:translate-x-0 ${
              theme.sidebar
            } ${mobileMenuOpen ? 'translate-x-0 top-16' : '-translate-x-full'}`}
          >
            <div className="px-2 mb-3 text-[11px] font-bold uppercase tracking-wider opacity-60">
              {isAdmin ? 'Executive Command' : 'Officer Operations'}
            </div>
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon
                const active =
                  location.pathname === item.to ||
                  (item.to !== '/' && location.pathname.startsWith(item.to))
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                      active ? theme.activeNav : theme.inactiveNav
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </aside>
        )}

        <main className={`flex-1 p-4 sm:p-6 min-w-0 pb-24 ${!useSidebar ? 'max-w-6xl mx-auto' : ''}`}>
          {children}
        </main>
      </div>

      {/* Global Floating AI & Voice Assistant + SOS Modal */}
      <AIAssistantWidget />
      <SOSButtonModal open={sosOpen} onClose={() => setSosOpen(false)} />
    </div>
  )
}
