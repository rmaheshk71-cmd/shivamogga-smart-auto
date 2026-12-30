import React, { useEffect, useState } from 'react'
import { Award, Moon, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function DriverPermitsPage() {
  const [vehicles, setVehicles] = useState([])
  const [permits, setPermits] = useState([])
  const [form, setForm] = useState({
    vehicle_id: '',
    valid_from: new Date().toISOString().slice(0, 16),
    valid_until: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 16),
    operating_zone: 'Railway Station - KSRTC - McGann Corridor',
  })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadData = async () => {
    try {
      const [meRes, permRes] = await Promise.all([api.get('/drivers/me'), api.get('/permits/')])
      setVehicles(meRes.data.vehicles || [])
      if (meRes.data.vehicles?.length > 0 && !form.vehicle_id) {
        setForm((f) => ({ ...f, vehicle_id: String(meRes.data.vehicles[0].id) }))
      }
      setPermits(permRes.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load permits'))
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleApply = async (e) => {
    e.preventDefault()
    setError('')
    setMsg('')
    try {
      await api.post('/permits/apply', {
        vehicle_id: Number(form.vehicle_id),
        valid_from: form.valid_from,
        valid_until: form.valid_until,
        operating_zone: form.operating_zone,
      })
      setMsg('Night-Duty Permit application submitted to Traffic Police Officer queue.')
      loadData()
    } catch (err) {
      setError(getApiError(err, 'Application failed'))
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Night-Duty Permit Application &amp; Digital Permit Card
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Apply for or renew your 10:00 PM – 5:00 AM operating permit. Approved permits carry an
          HMAC-SHA256 cryptographic signature.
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

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <form
          onSubmit={handleApply}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Moon className="w-5 h-5 text-indigo-600" />
            Apply / Renew Night-Duty Permit
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle</label>
            <select
              value={form.vehicle_id}
              onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.reg_number} ({v.approval_status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Operating Zone / Corridor
            </label>
            <input
              type="text"
              required
              value={form.operating_zone}
              onChange={(e) => setForm({ ...form, operating_zone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valid From</label>
              <input
                type="datetime-local"
                required
                value={form.valid_from}
                onChange={(e) => setForm({ ...form, valid_from: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valid Until</label>
              <input
                type="datetime-local"
                required
                value={form.valid_until}
                onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-sm"
          >
            Submit Night-Duty Permit Request
          </button>
        </form>

        {/* Verifiable Permit Cards */}
        <div className="space-y-4">
          {permits.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 text-sm">
              No Night-Duty Permits issued yet.
            </div>
          ) : (
            permits.map((p) => (
              <div
                key={p.id}
                className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl p-5 shadow-md border border-indigo-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold uppercase">
                      <Award className="w-4 h-4" />
                      Shivamogga Night-Duty Permit
                    </div>
                    <div className="font-mono font-bold text-lg mt-0.5">{p.permit_number}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge status={p.effective_status} />
                      {p.signature_valid && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                          <ShieldCheck className="w-3.5 h-3.5" /> HMAC Signed
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="bg-white p-1.5 rounded-lg">
                    <QRCodeSVG
                      value={`PERMIT:${p.permit_number}|SIG:${p.qr_signature.slice(0, 16)}`}
                      size={74}
                    />
                  </div>
                </div>
                <div className="text-xs text-slate-300 space-y-1 border-t border-white/10 pt-3">
                  <div>
                    Vehicle: <strong className="font-plate text-white">{p.vehicle_reg_number}</strong>{' '}
                    • Zone: {p.operating_zone}
                  </div>
                  <div>
                    Valid: {new Date(p.valid_from).toLocaleDateString()} →{' '}
                    {new Date(p.valid_until).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
