import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator, Car, MapPin, QrCode, Radio, ShieldCheck, Ticket } from 'lucide-react'
import api from '../../api/client'
import { useLanguage } from '../../context/LanguageContext'
import ShivamoggaMap from '../../components/ShivamoggaMap'

export default function PublicHome() {
  const { t } = useLanguage()
  const [stands, setStands] = useState([])
  const [liveAutos, setLiveAutos] = useState([])
  const [availCount, setAvailCount] = useState(0)
  const [fareRule, setFareRule] = useState(null)

  useEffect(() => {
    const load = () => {
      api
        .get('/availability/live')
        .then((r) => {
          setStands(r.data.stands || [])
          setLiveAutos(r.data.autos || [])
          setAvailCount(r.data.summary?.total_available ?? 0)
        })
        .catch(() => {
          api.get('/stands').then((r) => setStands(r.data)).catch(() => {})
        })
    }
    load()
    api.get('/fares/rules').then((r) => setFareRule(r.data)).catch(() => {})
    const timer = setInterval(load, 8000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="space-y-6">
      {/* Clean Passenger Mobility Hub */}
      <div className="bg-white border border-emerald-200 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            {t('heroBadge')}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {t('heroTitle')}
          </h1>
          <p className="text-slate-600 text-sm">{t('heroDesc')}</p>

          {fareRule && (
            <div className="inline-flex flex-wrap gap-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <span>
                <strong>Base:</strong> ₹{fareRule.base_fare} ({fareRule.base_km} km)
              </span>
              <span>•</span>
              <span>
                <strong>Per km:</strong> ₹{fareRule.per_km_rate}
              </span>
              <span>•</span>
              <span>
                <strong>Night (10 PM–5 AM):</strong> {fareRule.night_multiplier}x
              </span>
              <span>•</span>
              <span className="text-emerald-700 font-bold">
                Max Auto Limit: 10 km
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
          <Link
            to="/fare-calculator"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm transition"
          >
            <Calculator className="w-4 h-4" />
            Book Prepaid Auto
          </Link>
          <div className="flex gap-2">
            <Link
              to="/availability"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              Live Autos ({availCount})
            </Link>
            <Link
              to="/verify"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-xs transition"
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-600" />
              {t('btnScanQR')}
            </Link>
          </div>
          <Link
            to="/queue"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-900 font-semibold text-xs transition"
          >
            <Ticket className="w-3.5 h-3.5" />
            {t('btnJoinQueue')}
          </Link>
        </div>
      </div>

      {/* Live Shivamogga Stands & Autos Map */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-600" />
            <h2 className="font-bold text-slate-900">
              Shivamogga Prepaid Stands &amp; Live Available Autos ({availCount} Ready Now)
            </h2>
          </div>
          <Link
            to="/driver/register"
            className="text-xs font-semibold text-slate-600 hover:text-emerald-700 inline-flex items-center gap-1"
          >
            <Car className="w-3.5 h-3.5" /> Driver Onboarding →
          </Link>
        </div>
        <ShivamoggaMap stands={stands} liveAutos={liveAutos} heightClass="h-96" />
      </div>
    </div>
  )
}
