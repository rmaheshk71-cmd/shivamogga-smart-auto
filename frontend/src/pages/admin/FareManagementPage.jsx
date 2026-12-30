import React, { useEffect, useState } from 'react'
import { Receipt, Save } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'

export default function FareManagementPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [form, setForm] = useState({
    base_fare: 40,
    base_km: 1.5,
    per_km_rate: 15,
    night_multiplier: 1.5,
    night_start_hour: 22,
    night_end_hour: 5,
    waiting_charge_per_15m: 10,
  })
  const [trips, setTrips] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/fares/rules').then((r) => setForm(r.data)).catch(() => {})
    api.get('/fares/trips').then((r) => setTrips(r.data)).catch(() => {})
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      await api.put('/fares/rules', {
        base_fare: Number(form.base_fare),
        base_km: Number(form.base_km),
        per_km_rate: Number(form.per_km_rate),
        night_multiplier: Number(form.night_multiplier),
        night_start_hour: Number(form.night_start_hour),
        night_end_hour: Number(form.night_end_hour),
        waiting_charge_per_15m: Number(form.waiting_charge_per_15m),
      })
      setMsg('RTA-approved Shivamogga fare structure updated and logged to audit trail.')
    } catch (err) {
      setError(getApiError(err, 'Failed to update fare rules'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Prepaid Fare Configuration &amp; Trip Ledger
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Only Senior Officers / Admins can modify approved prepaid tariffs. All changes take effect
          immediately on the citizen fare calculator.
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {msg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Receipt className="w-5 h-5 text-amber-600" />
            Approved Fare Rules
          </div>
          {!isAdmin && (
            <span className="text-xs px-2.5 py-1 rounded bg-slate-100 text-slate-600 font-semibold">
              Read-Only (Admin Only)
            </span>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Base Fare (₹)</label>
            <input
              type="number"
              step="0.5"
              disabled={!isAdmin}
              value={form.base_fare}
              onChange={(e) => setForm({ ...form, base_fare: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Base Distance (km)</label>
            <input
              type="number"
              step="0.1"
              disabled={!isAdmin}
              value={form.base_km}
              onChange={(e) => setForm({ ...form, base_km: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Per km Rate (₹)</label>
            <input
              type="number"
              step="0.5"
              disabled={!isAdmin}
              value={form.per_km_rate}
              onChange={(e) => setForm({ ...form, per_km_rate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Night Multiplier</label>
            <input
              type="number"
              step="0.1"
              disabled={!isAdmin}
              value={form.night_multiplier}
              onChange={(e) => setForm({ ...form, night_multiplier: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Night Start (Hour)</label>
            <input
              type="number"
              min="0"
              max="23"
              disabled={!isAdmin}
              value={form.night_start_hour}
              onChange={(e) => setForm({ ...form, night_start_hour: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Night End (Hour)</label>
            <input
              type="number"
              min="0"
              max="23"
              disabled={!isAdmin}
              value={form.night_end_hour}
              onChange={(e) => setForm({ ...form, night_end_hour: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Waiting / 15m (₹)
            </label>
            <input
              type="number"
              step="1"
              disabled={!isAdmin}
              value={form.waiting_charge_per_15m}
              onChange={(e) => setForm({ ...form, waiting_charge_per_15m: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        {isAdmin && (
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-bold hover:bg-slate-800"
          >
            <Save className="w-4 h-4" />
            Save Fare Structure
          </button>
        )}
      </form>

      {/* Recent Prepaid Receipts */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Issued Prepaid Trip Receipts</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Receipt Code</th>
                <th className="px-3 py-2">Route</th>
                <th className="px-3 py-2">Distance</th>
                <th className="px-3 py-2">Mode</th>
                <th className="px-3 py-2">Fare</th>
                <th className="px-3 py-2">Vehicle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trips.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2 font-mono text-xs font-bold">{t.receipt_code}</td>
                  <td className="px-3 py-2 text-xs">
                    {t.pickup} → {t.destination}
                  </td>
                  <td className="px-3 py-2 text-xs">{t.distance_km} km</td>
                  <td className="px-3 py-2 text-xs">{t.is_night ? 'Night' : 'Day'}</td>
                  <td className="px-3 py-2 font-bold">₹{t.estimated_fare}</td>
                  <td className="px-3 py-2 font-plate text-xs">{t.vehicle_reg_number || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
