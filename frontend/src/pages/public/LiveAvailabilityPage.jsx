import React, { useEffect, useState } from 'react'
import { Car, Compass, MapPin, Navigation, RefreshCw } from 'lucide-react'
import api from '../../api/client'
import { useLanguage } from '../../context/LanguageContext'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

export default function LiveAvailabilityPage() {
  const { t } = useLanguage()
  const [data, setData] = useState(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [userLoc, setUserLoc] = useState(null)
  const [loading, setLoading] = useState(false)

  const loadLive = async (loc = userLoc, filter = statusFilter) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (loc) {
        params.set('lat', String(loc.lat))
        params.set('lng', String(loc.lng))
      }
      if (filter) params.set('status_filter', filter)
      const res = await api.get(`/availability/live?${params.toString()}`)
      setData(res.data)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLive()
    const timer = setInterval(() => loadLive(), 5000)
    return () => clearInterval(timer)
  }, [statusFilter, userLoc])

  const useGpsLocation = () => {
    if (!navigator.geolocation) {
      setUserLoc({ lat: 13.9315, lng: 75.572, label: 'Shivamogga Central' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setUserLoc({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'Live GPS',
        }),
      () => setUserLoc({ lat: 13.9315, lng: 75.572, label: 'Shivamogga Central' }),
      { timeout: 3500 }
    )
  }

  const nearestStand = data?.stands?.find((s) => s.status === 'ACTIVE' && s.available_count > 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('availTitle')}</h1>
          <p className="text-sm text-slate-600 mt-1">{t('availSubtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={useGpsLocation}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
          >
            <Compass className="w-4 h-4" />
            Find Nearest Stand (GPS)
          </button>
          <button
            type="button"
            onClick={() => loadLive()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Nearby Landmark Quick Selector + Live Totals */}
      {data && (
        <div className="grid sm:grid-cols-4 gap-3">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-emerald-800 uppercase">Available Autos</div>
            <div className="text-2xl font-extrabold text-emerald-950 mt-0.5">
              {data.summary.total_available}
            </div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-amber-800 uppercase">Busy on Trip</div>
            <div className="text-2xl font-extrabold text-amber-950 mt-0.5">
              {data.summary.total_busy}
            </div>
          </div>
          <div className="bg-slate-100 border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-slate-600 uppercase">Off Duty</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
              {data.summary.total_off_duty}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Simulate Your Location
            </label>
            <select
              onChange={(e) => {
                const chosen = data.landmarks?.find((l) => l.name === e.target.value)
                if (chosen) setUserLoc({ lat: chosen.lat, lng: chosen.lng, label: chosen.name })
              }}
              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50"
            >
              <option value="">-- Pick Landmark --</option>
              {(data.landmarks || []).map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {userLoc && nearestStand && (
        <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs sm:text-sm text-indigo-950 flex items-center gap-2">
          <Navigation className="w-4 h-4 text-indigo-700 shrink-0" />
          <span>
            Nearest Stand to <strong>{userLoc.label}</strong>:{' '}
            <strong>{nearestStand.name}</strong> ({nearestStand.distance_km} km away) —{' '}
            <strong className="text-emerald-700">
              {nearestStand.available_count} Auto(s) Available Now
            </strong>{' '}
            (No booking required).
          </span>
        </div>
      )}

      {/* Interactive Live Map */}
      {data && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600">
              Stand pins show <strong>Available Auto Count</strong> • Square <strong>A</strong>{' '}
              badges show live auto positions (Green: Available, Amber: Busy)
            </div>
            <div className="flex gap-1.5">
              {[
                { key: '', label: 'All' },
                { key: 'AVAILABLE', label: 'Available' },
                { key: 'BUSY_ON_TRIP', label: 'Busy' },
              ].map((f) => (
                <button
                  key={f.key || 'ALL'}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    statusFilter === f.key
                      ? 'bg-navy-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <ShivamoggaMap
            stands={data.stands}
            liveAutos={data.autos}
            userLocation={userLoc}
            heightClass="h-96"
          />
        </div>
      )}

      {/* Stand-by-Stand Availability Cards */}
      {data && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.stands.map((s) => (
            <div
              key={s.stand_id}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                    {s.name}
                  </div>
                  <div className="text-xs text-slate-500">{s.area}</div>
                </div>
                <StatusBadge status={s.status} />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                  <Car className="w-4 h-4" />
                  {s.available_count} Available
                </span>
                <span className="text-amber-700 font-semibold">{s.busy_count} Busy</span>
                {typeof s.distance_km === 'number' && (
                  <span className="text-indigo-700 font-bold">{s.distance_km} km</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
