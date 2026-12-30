import React, { useEffect, useState } from 'react'
import { MapPin, PhoneCall, ShieldAlert, X } from 'lucide-react'
import api, { getApiError } from '../api/client'
import { useAuth } from '../context/AuthContext'
import StatusBadge from './StatusBadge'

export default function SOSButtonModal({
  open,
  onClose,
  defaultVehicle = '',
  defaultReceipt = '',
}) {
  const { user } = useAuth()
  const [form, setForm] = useState({
    citizen_name: user?.name || '',
    citizen_phone: user?.phone || '',
    vehicle_reg_number: defaultVehicle,
    trip_receipt_code: defaultReceipt,
    trigger_type: 'PANIC_BUTTON',
    notes: '',
  })

  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        citizen_name: f.citizen_name || user.name || '',
        citizen_phone: f.citizen_phone || user.phone || '',
      }))
    }
  }, [user])
  const [alertResult, setAlertResult] = useState(null)
  const [autoFilledPlate, setAutoFilledPlate] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let matchedPlate = defaultVehicle || ''
    let matchedReceipt = defaultReceipt || ''

    try {
      const saved = JSON.parse(localStorage.getItem('smg_active_ride') || 'null')
      if (saved?.vehicle_reg_number && ['CONFIRMED', 'IN_PROGRESS'].includes(saved.status)) {
        matchedPlate = matchedPlate || saved.vehicle_reg_number
        matchedReceipt = matchedReceipt || saved.receipt_code || saved.booking_code || ''
      }
    } catch {
      // ignore storage errors
    }

    if (matchedPlate) {
      setAutoFilledPlate(matchedPlate)
      setForm((f) => ({
        ...f,
        vehicle_reg_number: f.vehicle_reg_number || matchedPlate,
        trip_receipt_code: f.trip_receipt_code || matchedReceipt,
      }))
    } else if (user && ['PASSENGER', 'PUBLIC'].includes(user.role)) {
      api
        .get('/auth/passenger/history')
        .then((res) => {
          const active = (res.data?.prepaid_bookings || []).find(
            (b) => ['CONFIRMED', 'IN_PROGRESS'].includes(b.status) && b.vehicle_reg_number
          )
          if (active) {
            setAutoFilledPlate(active.vehicle_reg_number)
            setForm((f) => ({
              ...f,
              vehicle_reg_number: f.vehicle_reg_number || active.vehicle_reg_number,
              trip_receipt_code: f.trip_receipt_code || active.receipt_code || active.booking_code || '',
            }))
          }
        })
        .catch(() => {})
    }
  }, [open, user, defaultVehicle, defaultReceipt])

  if (!open) return null

  const triggerSos = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const sendPayload = async (lat, lng) => {
      try {
        const res = await api.post('/safety/sos', {
          ...form,
          vehicle_reg_number: form.vehicle_reg_number || null,
          trip_receipt_code: form.trip_receipt_code || null,
          lat,
          lng,
        })
        setAlertResult(res.data)
      } catch (err) {
        setError(getApiError(err, 'Failed to send SOS'))
      } finally {
        setLoading(false)
      }
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendPayload(pos.coords.latitude, pos.coords.longitude),
        () => sendPayload(13.9299, 75.5681),
        { timeout: 3000 }
      )
    } else {
      sendPayload(13.9299, 75.5681)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border-2 border-red-500 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-red-700 font-extrabold text-lg">
            <ShieldAlert className="w-6 h-6 animate-pulse" />
            Passenger SOS Guardian
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!alertResult ? (
          <form onSubmit={triggerSos} className="space-y-3">
            <p className="text-xs text-slate-600">
              Immediately broadcasts your live GPS coordinates &amp; auto-rickshaw plate to
              Shivamogga Traffic Police Control Room.
            </p>
            {error && (
              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}
            <input
              type="text"
              required
              placeholder="Your Name"
              value={form.citizen_name}
              onChange={(e) => setForm({ ...form, citizen_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Your Mobile Phone (+91-...)"
              value={form.citizen_phone}
              onChange={(e) => setForm({ ...form, citizen_phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="space-y-1">
              {autoFilledPlate && (
                <div className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
                  Auto-filled from your active auto ride: {autoFilledPlate}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Auto Reg (KA-14-...)"
                  value={form.vehicle_reg_number}
                  onChange={(e) => setForm({ ...form, vehicle_reg_number: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-plate"
                />
                <select
                  value={form.trigger_type}
                  onChange={(e) => setForm({ ...form, trigger_type: e.target.value })}
                  className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="PANIC_BUTTON">Panic / Unsafe Situation</option>
                  <option value="ROUTE_DEVIATION">Route Deviation</option>
                  <option value="NIGHT_SAFETY_CHECK">Night Safety Check</option>
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              placeholder="Optional landmark or emergency note..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <PhoneCall className="w-4 h-4" />
              {loading ? 'Broadcasting SOS...' : 'TRIGGER LIVE POLICE SOS'}
            </button>
          </form>
        ) : (
          <div className="space-y-3 bg-red-50 border border-red-200 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono font-extrabold text-red-900 text-base">
                {alertResult.alert_code}
              </span>
              <StatusBadge status={alertResult.status} />
            </div>
            <p className="text-xs text-red-800">
              Shivamogga Traffic Police Control Room has received your alert and simulated SMS
              confirmation has been sent.
            </p>
            <div className="text-xs font-mono text-slate-700 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-red-600" />
              GPS: {alertResult.lat.toFixed(4)}, {alertResult.lng.toFixed(4)}
            </div>
            <button
              type="button"
              onClick={() => {
                setAlertResult(null)
                onClose()
              }}
              className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
