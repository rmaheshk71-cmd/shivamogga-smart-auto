import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Car, KeyRound, Lock, MapPin, ShieldCheck } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

export default function RideTrackingPage() {
  const { token } = useParams()
  const [data, setData] = useState(null)
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const loadStatus = async () => {
    try {
      const res = await api.get(`/track/${encodeURIComponent(token)}`)
      setData(res.data)
      setError('')
    } catch (err) {
      setError(getApiError(err, 'Invalid or expired tracking link'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStatus()
    const timer = setInterval(loadStatus, 10000)
    return () => clearInterval(timer)
  }, [token])

  const handleVerifyOtp = async (e) => {
    e.preventDefault()
    setError('')
    try {
      const res = await api.post(`/track/${encodeURIComponent(token)}/verify-otp`, {
        ride_otp: otp.trim(),
      })
      setData(res.data)
    } catch (err) {
      setError(getApiError(err, 'Invalid Ride OTP'))
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-slate-500">Loading guardian ride tracker...</div>
  }

  if (error && !data) {
    return (
      <div className="max-w-md mx-auto mt-10 bg-red-50 border border-red-200 rounded-xl p-6 text-center text-sm text-red-700">
        {error}
      </div>
    )
  }

  // Rule 7: When ride ends or is cancelled, show ONLY "Ride completed" or "Ride cancelled"
  if (data && !data.tracking_active) {
    return (
      <div className="max-w-md mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm space-y-3">
        <ShieldCheck className="w-10 h-10 text-slate-600 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">{data.message}</h1>
        <p className="text-xs text-slate-500">
          Live location tracking has stopped for this trip.
        </p>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Guardian Live Ride Tracker</h1>
        <p className="text-sm text-slate-600 mt-1">
          Shared trip status for <strong>{data.passenger_name}</strong>. No login required.
        </p>
      </div>

      {/* Safe Ride & Auto Details (No driver address, payment details, or other rides) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Car className="w-5 h-5 text-emerald-600" />
            <span className="px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-plate text-sm">
              {data.vehicle_reg_number}
            </span>
            <span>• {data.driver_name}</span>
          </div>
          <StatusBadge status={data.ride_status} />
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-xs text-slate-500">Pickup</div>
            <div className="font-semibold text-slate-900">{data.pickup}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Drop</div>
            <div className="font-semibold text-slate-900">{data.destination}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* OTP Gate for Live Map Location */}
      {!data.otp_verified ? (
        <form
          onSubmit={handleVerifyOtp}
          className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
            <Lock className="w-4 h-4" />
            Enter 4-Digit Ride OTP to Unlock Live Location Map
          </div>
          <p className="text-xs text-amber-900">
            Enter the Ride OTP shared by the passenger in your WhatsApp message.
          </p>
          <div className="flex gap-2 max-w-xs">
            <input
              type="text"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="e.g. 4829"
              className="flex-1 px-3 py-2 text-sm border border-amber-300 rounded-lg font-mono bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-bold"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Unlock Map
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <MapPin className="w-4 h-4" />
              Live Auto Location Unlocked (Auto-Refreshes every 10s)
            </span>
            {data.live_location && (
              <span className="font-mono text-slate-600">
                {data.live_location.location_label} ({data.live_location.lat.toFixed(4)},{' '}
                {data.live_location.lng.toFixed(4)})
              </span>
            )}
          </div>
          {data.live_location && (
            <ShivamoggaMap
              liveAutos={[
                {
                  vehicle_id: 1,
                  reg_number: data.vehicle_reg_number,
                  availability_status: 'BUSY_ON_TRIP',
                  lat: data.live_location.lat,
                  lng: data.live_location.lng,
                  location_label: data.live_location.location_label,
                  night_duty_authorized: true,
                },
              ]}
              heightClass="h-80"
            />
          )}
        </div>
      )}
    </div>
  )
}
