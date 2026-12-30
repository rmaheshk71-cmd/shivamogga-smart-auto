import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Car, History, MessageCircle, MessageSquareWarning, Navigation, ShieldAlert, Star, Ticket } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

export default function PassengerHistoryPage() {
  const [data, setData] = useState(null)
  const [liveBooking, setLiveBooking] = useState(null)
  const [ratingMap, setRatingMap] = useState({})
  const [commentMap, setCommentMap] = useState({})
  const [error, setError] = useState('')

  const loadHistory = async () => {
    try {
      const r = await api.get('/auth/passenger/history')
      setData(r.data)
      const active = (r.data?.prepaid_bookings || []).find((b) =>
        ['CONFIRMED', 'IN_PROGRESS'].includes(b.status)
      )
      if (active) {
        const liveRes = await api.get(`/fares/booking/${active.booking_code}`)
        setLiveBooking(liveRes.data)
      } else {
        setLiveBooking(null)
      }
    } catch (err) {
      setError(getApiError(err, 'Failed to load passenger history'))
    }
  }

  useEffect(() => {
    loadHistory()
    const timer = setInterval(loadHistory, 4000)
    return () => clearInterval(timer)
  }, [])

  const submitRating = async (bookingCode) => {
    setError('')
    try {
      await api.post(`/fares/booking/${bookingCode}/feedback`, {
        rating: ratingMap[bookingCode] || 5,
        tags: 'Staff-Escrow Ride',
        comment: (commentMap[bookingCode] || '').trim() || null,
        passenger_name: data?.user?.name || 'Passenger',
      })
      loadHistory()
    } catch (err) {
      setError(getApiError(err, 'Failed to save rating'))
    }
  }

  if (error) {
    return (
      <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
        {error}
      </div>
    )
  }
  if (!data) {
    return <div className="p-8 text-center text-slate-500">Loading your passes &amp; history...</div>
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Passes, Grievances &amp; Safety History
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Logged in as <strong>{data.user.name}</strong> ({data.user.phone}) — your name &amp;
            phone are auto-filled across Queue, Grievances, and SOS.
          </p>
        </div>
        <Link
          to="/queue"
          className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold hover:bg-slate-800"
        >
          + Claim New Stand Queue Pass
        </Link>
      </div>

      {/* Prepaid Auto Bookings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Car className="w-5 h-5 text-indigo-600" />
            My Prepaid Auto Bookings ({data.prepaid_bookings?.length || 0})
          </div>
          <Link to="/fare-calculator" className="text-xs font-bold text-indigo-700 hover:underline">
            + Book Prepaid Auto
          </Link>
        </div>
        {liveBooking?.live_map && (
          <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50/60 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-emerald-900 inline-flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-emerald-600 animate-pulse" />
                {liveBooking.status === 'IN_PROGRESS'
                  ? `LIVE TRIP MAP — Travelling in ${liveBooking.vehicle_reg_number}`
                  : `Active Ride Ready — ${liveBooking.vehicle_reg_number} (Waiting for OTP)`}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-bold">
                {liveBooking.status === 'IN_PROGRESS'
                  ? `ETA ~${liveBooking.live_map.eta_mins} min • ${liveBooking.live_map.progress_pct}%`
                  : `OTP: ${liveBooking.ride_otp}`}
              </span>
            </div>
            <ShivamoggaMap
              stands={[
                {
                  id: 'pickup',
                  name: `Pickup: ${liveBooking.live_map.pickup.name}`,
                  area: 'Prepaid Stand',
                  lat: liveBooking.live_map.pickup.lat,
                  lng: liveBooking.live_map.pickup.lng,
                  status: 'ACTIVE',
                  capacity: 20,
                },
              ]}
              dropPin={{
                lat: liveBooking.live_map.drop.lat,
                lng: liveBooking.live_map.drop.lng,
                label: liveBooking.live_map.drop.name,
              }}
              liveAutos={[
                {
                  vehicle_id: 'active-ride-auto',
                  reg_number: liveBooking.live_map.live_auto.reg_number,
                  availability_status: liveBooking.status === 'IN_PROGRESS' ? 'BUSY_ON_TRIP' : 'AVAILABLE',
                  lat: liveBooking.live_map.live_auto.lat,
                  lng: liveBooking.live_map.live_auto.lng,
                  location_label: `${liveBooking.pickup} → ${liveBooking.destination}`,
                  night_duty_authorized: true,
                },
              ]}
              routes={[
                {
                  route_type: 'FASTEST',
                  title: `${liveBooking.pickup} → ${liveBooking.destination}`,
                  corridor: liveBooking.vehicle_reg_number,
                  distance_km: liveBooking.distance_km,
                  estimated_mins: liveBooking.live_map.eta_mins,
                  traffic_level: 'LIVE',
                  color: '#059669',
                  recommended: true,
                  polyline: liveBooking.live_map.polyline,
                },
              ]}
              heightClass="h-56"
            />
          </div>
        )}

        {!data.prepaid_bookings || data.prepaid_bookings.length === 0 ? (
          <p className="text-sm text-slate-500">No prepaid auto bookings yet.</p>
        ) : (
          <div className="space-y-2.5">
            {data.prepaid_bookings.map((b) => (
              <div
                key={b.booking_code}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {b.booking_code}
                      </span>
                      <StatusBadge status={b.status} />
                      {b.vehicle_reg_number && (
                        <span className="px-2 py-0.5 rounded bg-amber-300 text-slate-950 font-plate font-bold">
                          {b.vehicle_reg_number}
                        </span>
                      )}
                      {b.ride_otp && ['CONFIRMED', 'IN_PROGRESS'].includes(b.status) && (
                        <span className="px-2 py-0.5 rounded bg-navy-900 text-amber-300 font-mono font-bold">
                          OTP: {b.ride_otp}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-700">
                      {b.pickup} → <strong>{b.destination}</strong> • Paid to Prepaid Staff: ₹{b.ride_fare_amount} (₹0 to Driver • {b.ride_payment_status})
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {b.tracking_url && ['CONFIRMED', 'IN_PROGRESS'].includes(b.status) && (
                      <a
                        href={`https://wa.me/91${b.guardian_phone}?text=${encodeURIComponent(
                          `Shivamogga Smart Auto Ride Alert\nAuto: ${b.vehicle_reg_number}\nRoute: ${b.pickup} -> ${b.destination}\nTrack Live (OTP ${b.ride_otp}): ${b.tracking_url}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Guardian
                      </a>
                    )}
                    {['CONFIRMED', 'IN_PROGRESS'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/fares/booking/${b.booking_code}/lifecycle`, {
                            action: 'COMPLETE',
                          })
                          loadHistory()
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-semibold"
                      >
                        Complete Ride
                      </button>
                    )}
                  </div>
                </div>

                {/* Post-Ride Star Rating & Feedback */}
                {b.status === 'COMPLETED' && (
                  <div className="pt-2 border-t border-slate-200">
                    {b.feedback ? (
                      <div className="text-emerald-800 font-semibold">
                        Your Rating: {'★'.repeat(b.feedback.rating)} ({b.feedback.rating}/5)
                        {b.feedback.comment ? ` — "${b.feedback.comment}"` : ''}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-800">Rate this completed ride:</span>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() => setRatingMap({ ...ratingMap, [b.booking_code]: num })}
                              className="p-0.5"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  (ratingMap[b.booking_code] || 5) >= num
                                    ? 'text-amber-500 fill-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          placeholder="Add feedback (optional)..."
                          value={commentMap[b.booking_code] || ''}
                          onChange={(e) =>
                            setCommentMap({ ...commentMap, [b.booking_code]: e.target.value })
                          }
                          className="flex-1 min-w-[160px] px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => submitRating(b.booking_code)}
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                        >
                          Submit Rating
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Queue Boarding Passes */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Ticket className="w-5 h-5 text-emerald-600" />
          My Stand Queue Boarding Passes ({data.queue_tokens.length})
        </div>
        {data.queue_tokens.length === 0 ? (
          <p className="text-sm text-slate-500">No queue boarding passes yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {data.queue_tokens.map((q) => (
              <div
                key={q.token_code}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="font-mono font-bold text-sm text-slate-900">{q.token_code}</div>
                  <div className="text-slate-700">
                    {q.stand_name} → <strong>{q.destination}</strong>
                  </div>
                  <div className="text-slate-500">Est. Fare: ₹{q.estimated_fare}</div>
                  {q.assigned_vehicle_reg && (
                    <div className="font-plate font-bold text-emerald-700">
                      Auto: {q.assigned_vehicle_reg}
                    </div>
                  )}
                </div>
                <StatusBadge status={q.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Grievances */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <MessageSquareWarning className="w-5 h-5 text-amber-600" />
          My Submitted Grievances ({data.complaints.length})
        </div>
        {data.complaints.length === 0 ? (
          <p className="text-sm text-slate-500">No complaints submitted.</p>
        ) : (
          <div className="space-y-2.5">
            {data.complaints.map((c) => (
              <div
                key={c.ticket_number}
                className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm">{c.ticket_number}</span>
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-semibold">
                      {c.auto_category}
                    </span>
                    <StatusBadge status={c.priority} />
                  </div>
                  {c.resolution_notes && (
                    <div className="text-slate-600">Resolution: {c.resolution_notes}</div>
                  )}
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SOS History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <ShieldAlert className="w-5 h-5 text-red-600" />
          My SOS Safety Alerts ({data.sos_alerts.length})
        </div>
        {data.sos_alerts.length === 0 ? (
          <p className="text-sm text-slate-500">No SOS alerts triggered.</p>
        ) : (
          <div className="space-y-2">
            {data.sos_alerts.map((s) => (
              <div
                key={s.alert_code}
                className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-mono font-bold">{s.alert_code}</span> • Auto:{' '}
                  <span className="font-plate font-bold">{s.vehicle_reg_number || 'N/A'}</span>
                </div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="text-xs text-slate-500 flex items-center gap-1.5">
        <History className="w-4 h-4" />
        All citizen portals remain open without login too — signing in adds 1-click auto-fill and
        personal trip/grievance tracking.
      </div>
    </div>
  )
}
