import React, { useEffect, useState } from 'react'
import { MapPin, Plus, Receipt, Save } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

export default function AdminOperationsPage() {
  const [tab, setTab] = useState('fares') // 'fares' | 'stands'
  const [fareForm, setFareForm] = useState({
    base_fare: 40,
    base_km: 1.5,
    per_km_rate: 15,
    night_multiplier: 1.5,
    night_start_hour: 22,
    night_end_hour: 5,
    waiting_charge_per_15m: 10,
  })
  const [trips, setTrips] = useState([])
  const [stands, setStands] = useState([])
  const [standForm, setStandForm] = useState({
    name: '',
    area: '',
    lat: 13.9315,
    lng: 75.5685,
    capacity: 25,
    status: 'ACTIVE',
  })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadAll = () => {
    api.get('/fares/rules').then((r) => setFareForm(r.data)).catch(() => {})
    api.get('/fares/trips').then((r) => setTrips(r.data)).catch(() => {})
    api.get('/stands').then((r) => setStands(r.data)).catch(() => {})
  }

  useEffect(() => {
    loadAll()
  }, [])

  const saveFareRules = async (e) => {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      await api.put('/fares/rules', {
        base_fare: Number(fareForm.base_fare),
        base_km: Number(fareForm.base_km),
        per_km_rate: Number(fareForm.per_km_rate),
        night_multiplier: Number(fareForm.night_multiplier),
        night_start_hour: Number(fareForm.night_start_hour),
        night_end_hour: Number(fareForm.night_end_hour),
        waiting_charge_per_15m: Number(fareForm.waiting_charge_per_15m),
      })
      setMsg('Approved tariff structure updated and logged to audit trail.')
    } catch (err) {
      setError(getApiError(err, 'Failed to update tariff'))
    }
  }

  const createStand = async (e) => {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      await api.post('/stands', {
        ...standForm,
        lat: Number(standForm.lat),
        lng: Number(standForm.lng),
        capacity: Number(standForm.capacity),
      })
      setMsg(`Prepaid Stand "${standForm.name}" added to Shivamogga GIS network.`)
      setStandForm({ name: '', area: '', lat: 13.9315, lng: 75.5685, capacity: 25, status: 'ACTIVE' })
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Failed to create stand'))
    }
  }

  const toggleStandStatus = async (stand, status) => {
    try {
      await api.put(`/stands/${stand.id}`, { status })
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Update failed'))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tariff Control &amp; Prepaid Stands (GIS)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Commissioner executive controls for RTA fares, official receipts ledger, and
            Shivamogga prepaid auto stand booths.
          </p>
        </div>

        <div className="flex gap-2 bg-white p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('fares')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === 'fares' ? 'bg-slate-900 text-amber-300' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Receipt className="w-4 h-4" />
            Tariff &amp; Trip Ledger
          </button>
          <button
            type="button"
            onClick={() => setTab('stands')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === 'stands' ? 'bg-slate-900 text-amber-300' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-4 h-4" />
            Auto Stands (GIS)
          </button>
        </div>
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

      {tab === 'fares' ? (
        <div className="space-y-6">
          <form
            onSubmit={saveFareRules}
            className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-600" />
                Approved RTA Tariff Structure
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                Max Auto-Rickshaw Service Limit: 10 km from Stand
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Fare (₹)</label>
                <input
                  type="number"
                  step="0.5"
                  value={fareForm.base_fare}
                  onChange={(e) => setFareForm({ ...fareForm, base_fare: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Distance (km)</label>
                <input
                  type="number"
                  step="0.1"
                  value={fareForm.base_km}
                  onChange={(e) => setFareForm({ ...fareForm, base_km: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Per km Rate (₹)</label>
                <input
                  type="number"
                  step="0.5"
                  value={fareForm.per_km_rate}
                  onChange={(e) => setFareForm({ ...fareForm, per_km_rate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Night Multiplier</label>
                <input
                  type="number"
                  step="0.1"
                  value={fareForm.night_multiplier}
                  onChange={(e) => setFareForm({ ...fareForm, night_multiplier: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-amber-300 text-sm font-bold hover:bg-slate-800"
            >
              <Save className="w-4 h-4" />
              Save Tariff Rules
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-slate-900">Issued Prepaid Trip Receipts</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Receipt Code</th>
                    <th className="px-3 py-2">Route</th>
                    <th className="px-3 py-2">Distance</th>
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
                      <td className="px-3 py-2 font-bold">₹{t.estimated_fare}</td>
                      <td className="px-3 py-2 font-plate text-xs">{t.vehicle_reg_number || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <ShivamoggaMap
                stands={stands}
                onSelectCoords={(lat, lng) => setStandForm((f) => ({ ...f, lat, lng }))}
                heightClass="h-96"
              />
            </div>

            <form
              onSubmit={createStand}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3"
            >
              <div className="font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-600" />
                Add Prepaid Stand (Click Map)
              </div>
              <input
                type="text"
                required
                placeholder="Stand Name"
                value={standForm.name}
                onChange={(e) => setStandForm({ ...standForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Area / Road"
                value={standForm.area}
                onChange={(e) => setStandForm({ ...standForm, area: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={standForm.lat}
                  onChange={(e) => setStandForm({ ...standForm, lat: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={standForm.lng}
                  onChange={(e) => setStandForm({ ...standForm, lng: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <input
                type="number"
                min="1"
                value={standForm.capacity}
                onChange={(e) => setStandForm({ ...standForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-900 text-amber-300 text-sm font-bold"
              >
                <Plus className="w-4 h-4" /> Create Stand
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Stand Name</th>
                  <th className="px-3 py-2">Area</th>
                  <th className="px-3 py-2">Capacity</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Set Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stands.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 font-semibold">{s.name}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{s.area}</td>
                    <td className="px-3 py-2">{s.capacity}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-3 py-2 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => toggleStandStatus(s, 'ACTIVE')}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-xs"
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStandStatus(s, 'MAINTENANCE')}
                        className="px-2 py-1 rounded bg-amber-500 text-white text-xs"
                      >
                        Maint.
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStandStatus(s, 'INACTIVE')}
                        className="px-2 py-1 rounded bg-slate-600 text-white text-xs"
                      >
                        Inactive
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
