import React, { useEffect, useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

export default function StandManagementPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [stands, setStands] = useState([])
  const [form, setForm] = useState({
    name: '',
    area: '',
    lat: 13.9315,
    lng: 75.5685,
    capacity: 25,
    status: 'ACTIVE',
  })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadStands = () => {
    api.get('/stands').then((r) => setStands(r.data)).catch(() => {})
  }

  useEffect(() => {
    loadStands()
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      await api.post('/stands', {
        ...form,
        lat: Number(form.lat),
        lng: Number(form.lng),
        capacity: Number(form.capacity),
      })
      setMsg(`Prepaid Stand "${form.name}" added to Shivamogga GIS network.`)
      setForm({ name: '', area: '', lat: 13.9315, lng: 75.5685, capacity: 25, status: 'ACTIVE' })
      loadStands()
    } catch (err) {
      setError(getApiError(err, 'Failed to add stand'))
    }
  }

  const toggleStatus = async (stand, status) => {
    try {
      await api.put(`/stands/${stand.id}`, { status })
      loadStands()
    } catch (err) {
      setError(getApiError(err, 'Update failed'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Prepaid Auto Stand Management (GIS)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Click anywhere on the Shivamogga map to set coordinates for a new prepaid auto booth, or
          manage operational status of existing stands.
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

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <ShivamoggaMap
            stands={stands}
            onSelectCoords={isAdmin ? (lat, lng) => setForm((f) => ({ ...f, lat, lng })) : null}
            heightClass="h-96"
          />
        </div>

        {isAdmin && (
          <form
            onSubmit={handleCreate}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3"
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <MapPin className="w-5 h-5 text-emerald-600" />
              Add Prepaid Stand
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stand Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Gopala Circle Stand"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Area / Road</label>
              <input
                type="text"
                required
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                placeholder="Gopala Main Road"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Latitude</label>
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={form.lat}
                  onChange={(e) => setForm({ ...form, lat: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Longitude</label>
                <input
                  type="number"
                  step="0.00001"
                  required
                  value={form.lng}
                  onChange={(e) => setForm({ ...form, lng: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Auto Capacity</label>
              <input
                type="number"
                min="1"
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-bold hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" /> Create Stand
            </button>
          </form>
        )}
      </div>

      {/* Stands Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Stand Name</th>
                <th className="px-3 py-2">Area</th>
                <th className="px-3 py-2">Coordinates</th>
                <th className="px-3 py-2">Capacity</th>
                <th className="px-3 py-2">Status</th>
                {isAdmin && <th className="px-3 py-2 text-right">Set Status</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stands.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-semibold">{s.name}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{s.area}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {s.lat}, {s.lng}
                  </td>
                  <td className="px-3 py-2">{s.capacity}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={s.status} />
                  </td>
                  {isAdmin && (
                    <td className="px-3 py-2 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => toggleStatus(s, 'ACTIVE')}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-xs"
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(s, 'MAINTENANCE')}
                        className="px-2 py-1 rounded bg-amber-500 text-white text-xs"
                      >
                        Maint.
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(s, 'INACTIVE')}
                        className="px-2 py-1 rounded bg-slate-600 text-white text-xs"
                      >
                        Inactive
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
