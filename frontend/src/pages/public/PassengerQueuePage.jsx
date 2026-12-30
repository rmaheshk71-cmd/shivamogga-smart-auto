import React, { useEffect, useState } from 'react'
import { Clock, HeartHandshake, Send, Ticket, Users } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import StatusBadge from '../../components/StatusBadge'

export default function PassengerQueuePage() {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [stands, setStands] = useState([])
  const [landmarks, setLandmarks] = useState([])
  const [maxRadiusKm, setMaxRadiusKm] = useState(10)
  const [selectedStandId, setSelectedStandId] = useState('')
  const [boardingPass, setBoardingPass] = useState(null)
  const [lookupCode, setLookupCode] = useState('Q-SHI-001')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    passenger_name: user?.name || '',
    passenger_phone: user?.phone || '',
    destination: 'McGann District Hospital',
    drop_lat: 13.9344,
    drop_lng: 75.5656,
    passengers_count: '1',
    is_priority_lane: false,
    priority_reason: 'Women Travelling at Night / Senior Citizen / Medical',
  })

  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        passenger_name: f.passenger_name || user.name || '',
        passenger_phone: f.passenger_phone || user.phone || '',
      }))
    }
  }, [user])

  const loadSummary = async () => {
    try {
      const res = await api.get('/queue/stands-summary')
      setStands(res.data)
      if (!selectedStandId && res.data.length > 0) {
        const active = res.data.find((s) => s.status === 'ACTIVE') || res.data[0]
        setSelectedStandId(String(active.stand_id))
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadSummary()
    api
      .get('/fares/landmarks')
      .then((r) => {
        if (r.data?.landmarks?.length) setLandmarks(r.data.landmarks)
        if (r.data?.max_radius_km) setMaxRadiusKm(r.data.max_radius_km)
      })
      .catch(() => {})
    const timer = setInterval(loadSummary, 5000)
    return () => clearInterval(timer)
  }, [])

  const handleJoin = async (e) => {
    e.preventDefault()
    setError('')
    setMsg('')
    const cleanPhone = form.passenger_phone.replace(/\D/g, '')
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6-9.')
      return
    }
    try {
      const res = await api.post('/queue/join', {
        stand_id: Number(selectedStandId),
        passenger_name: form.passenger_name,
        passenger_phone: cleanPhone,
        destination: form.destination,
        drop_lat: form.drop_lat,
        drop_lng: form.drop_lng,
        passengers_count: Number(form.passengers_count),
        is_priority_lane: form.is_priority_lane,
        priority_reason: form.is_priority_lane ? form.priority_reason : null,
      })
      setBoardingPass(res.data)
      setLookupCode(res.data.token_code)
      setMsg(`Virtual Boarding Pass ${res.data.token_code} issued!`)
      loadSummary()
    } catch (err) {
      setError(getApiError(err, 'Could not join queue'))
    }
  }

  const handleLookup = async (e) => {
    e.preventDefault()
    setError('')
    try {
      const res = await api.get(`/queue/token/${encodeURIComponent(lookupCode.trim())}`)
      setBoardingPass(res.data)
    } catch (err) {
      setError(getApiError(err, 'Token not found'))
    }
  }

  const handleDispatchNext = async (standId) => {
    setError('')
    setMsg('')
    try {
      const res = await api.post(`/queue/stands/${standId}/dispatch-next`, {})
      setMsg(
        `Dispatched ${res.data.token_code} (${res.data.passenger_name}) -> Auto ${res.data.assigned_vehicle_reg}`
      )
      if (boardingPass?.token_code === res.data.token_code) {
        setBoardingPass(res.data)
      }
      loadSummary()
    } catch (err) {
      setError(getApiError(err, 'Dispatch failed'))
    }
  }

  const canDispatch = user && ['OFFICER', 'ADMIN', 'DRIVER'].includes(user.role)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('queueTitle')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('queueSubtitle')}</p>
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

      {/* Live Stand Wait-Time Board */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {stands.map((s) => (
          <div
            key={s.stand_id}
            className={`bg-white border rounded-xl p-4 shadow-sm space-y-2.5 ${
              String(s.stand_id) === selectedStandId
                ? 'border-navy-900 ring-2 ring-navy-900/15'
                : 'border-slate-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-slate-900">{s.stand_name}</div>
                <div className="text-xs text-slate-500">{s.area}</div>
              </div>
              <StatusBadge status={s.status} />
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="inline-flex items-center gap-1 text-slate-700">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <strong>{s.waiting_count}</strong> waiting
                {s.priority_waiting_count > 0 && (
                  <span className="text-rose-600 font-semibold">
                    ({s.priority_waiting_count} priority)
                  </span>
                )}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Clock className="w-3.5 h-3.5" />
                ~{s.estimated_wait_mins} min wait
              </span>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={s.status !== 'ACTIVE'}
                onClick={() => setSelectedStandId(String(s.stand_id))}
                className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 disabled:opacity-40"
              >
                Select Stand
              </button>
              {canDispatch && s.waiting_count > 0 && (
                <button
                  type="button"
                  onClick={() => handleDispatchNext(s.stand_id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                >
                  <Send className="w-3 h-3" />
                  Dispatch Next
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        {/* Join Queue Form */}
        <form
          onSubmit={handleJoin}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Ticket className="w-5 h-5 text-amber-600" />
            Claim Virtual Stand Queue Token
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Prepaid Stand</label>
            <select
              value={selectedStandId}
              onChange={(e) => setSelectedStandId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {stands
                .filter((s) => s.status === 'ACTIVE')
                .map((s) => (
                  <option key={s.stand_id} value={s.stand_id}>
                    {s.stand_name} (~{s.estimated_wait_mins} min wait)
                  </option>
                ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Passenger Name
              </label>
              <input
                type="text"
                required
                value={form.passenger_name}
                onChange={(e) => setForm({ ...form, passenger_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                10-Digit Mobile (SMS Alert)
              </label>
              <input
                type="tel"
                maxLength={10}
                required
                value={form.passenger_phone}
                onChange={(e) => setForm({ ...form, passenger_phone: e.target.value.replace(/\D/g, '') })}
                placeholder="9845012345"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Drop Destination (Distance Auto-Calculated)
              </label>
              {landmarks.length > 0 ? (
                <select
                  value={form.destination}
                  onChange={(e) => {
                    const lm = landmarks.find((l) => l.name === e.target.value)
                    setForm({
                      ...form,
                      destination: e.target.value,
                      drop_lat: lm ? lm.lat : null,
                      drop_lng: lm ? lm.lng : null,
                    })
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {landmarks.map((l) => (
                    <option key={l.name} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={form.destination}
                  onChange={(e) => setForm({ ...form, destination: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Service Limit
              </label>
              <div className="px-3 py-2 text-xs font-bold rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                Max {maxRadiusKm} km Auto
              </div>
            </div>
          </div>

          {/* Priority Boarding Lane */}
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-rose-900 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_priority_lane}
                onChange={(e) => setForm({ ...form, is_priority_lane: e.target.checked })}
              />
              <HeartHandshake className="w-4 h-4 text-rose-600" />
              Enable Priority Boarding Lane (Women at Night / Elderly / Medical)
            </label>
            {form.is_priority_lane && (
              <input
                type="text"
                value={form.priority_reason}
                onChange={(e) => setForm({ ...form, priority_reason: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs border border-rose-300 rounded bg-white"
              />
            )}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-navy-900 hover:bg-slate-800 text-white font-bold text-sm"
          >
            Join Queue &amp; Get Boarding Pass
          </button>
        </form>

        {/* Track / View Virtual Boarding Pass */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <form onSubmit={handleLookup} className="flex gap-2">
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="Track Queue Token (e.g. Q-SHI-001)"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold"
            >
              Track Token
            </button>
          </form>

          {boardingPass ? (
            <div className="border-2 border-dashed border-slate-300 rounded-2xl p-5 bg-slate-50 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase text-indigo-700">
                    Virtual Prepaid Queue Pass
                  </div>
                  <div className="text-2xl font-mono font-extrabold text-slate-900">
                    {boardingPass.token_code}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <StatusBadge status={boardingPass.status} />
                    {boardingPass.is_priority_lane && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold">
                        PRIORITY LANE
                      </span>
                    )}
                  </div>
                </div>
                <QRCodeSVG
                  value={`QUEUE:${boardingPass.token_code}|STAND:${boardingPass.stand_name}`}
                  size={78}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-200 pt-3">
                <div>
                  <div className="text-slate-500">Stand</div>
                  <div className="font-semibold text-slate-900">{boardingPass.stand_name}</div>
                </div>
                <div>
                  <div className="text-slate-500">Destination</div>
                  <div className="font-semibold text-slate-900">{boardingPass.destination}</div>
                </div>
                <div>
                  <div className="text-slate-500">Queue Position</div>
                  <div className="font-bold text-indigo-700">
                    {boardingPass.status === 'WAITING'
                      ? `${boardingPass.ahead_in_queue} ahead (~${boardingPass.estimated_wait_mins} min)`
                      : boardingPass.status}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Approved Est. Fare</div>
                  <div className="font-bold text-slate-900">₹{boardingPass.estimated_fare}</div>
                </div>
              </div>

              {boardingPass.assigned_vehicle_reg && (
                <div className="p-3 rounded-xl bg-emerald-600 text-white flex items-center justify-between">
                  <div className="text-xs">
                    <div>Assigned Auto Ready for Boarding</div>
                    <div className="font-semibold">{boardingPass.assigned_driver_name}</div>
                  </div>
                  <div className="px-3 py-1 rounded bg-amber-300 text-slate-950 font-plate font-extrabold text-sm">
                    {boardingPass.assigned_vehicle_reg}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 text-sm">
              Join a stand queue or enter a token like <strong>Q-SHI-001</strong> to view your
              live boarding pass.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
