import React, { useEffect, useState } from 'react'
import { Car, CheckCircle2, Compass, IndianRupee, KeyRound, Navigation, Route, Zap } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

const DESTINATIONS = [
  'McGann District Hospital',
  'Shivamogga Town Railway Station',
  'KSRTC Bus Stand',
  'Private Bus Stand',
  'Sahyadri College',
  'Vidyanagar Circle',
  'Gopala Bus Stop',
  'Alkola Circle',
  'Gandhi Bazar',
  'Nidige Industrial Area',
  'Sogane Airport Terminal',
]

export default function DriverRoutesPage() {
  const [stands, setStands] = useState([])
  const [liveStatus, setLiveStatus] = useState(null)
  const [availForm, setAvailForm] = useState({
    availability_status: 'AVAILABLE',
    current_stand_id: '',
    current_lat: 13.9325,
    current_lng: 75.5768,
    location_label: 'Shivamogga Town Railway Station',
  })

  const [routeForm, setRouteForm] = useState({
    origin_stand_id: '',
    destination_name: 'McGann District Hospital',
    traffic_mode: 'HEAVY',
  })
  const [routeData, setRouteData] = useState(null)
  const [driverRides, setDriverRides] = useState({ completed_count: 0, total_earnings: 0, bookings: [] })
  const [driverFeedback, setDriverFeedback] = useState({ avg_rating: 5.0, total_reviews: 0, reviews: [] })
  const [otpMap, setOtpMap] = useState({})
  const [quickOtp, setQuickOtp] = useState('')
  const [verifiedRide, setVerifiedRide] = useState(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadAll = async () => {
    try {
      const [sRes, meRes, ridesRes, fbRes] = await Promise.all([
        api.get('/stands'),
        api.get('/availability/driver/me'),
        api.get('/fares/driver/bookings'),
        api.get('/fares/driver/feedback'),
      ])
      setStands(sRes.data)
      setLiveStatus(meRes.data)
      setDriverRides(ridesRes.data)
      setDriverFeedback(fbRes.data)
      setAvailForm({
        availability_status: meRes.data.availability_status,
        current_stand_id: String(meRes.data.current_stand_id || sRes.data[0]?.id || ''),
        current_lat: meRes.data.current_lat,
        current_lng: meRes.data.current_lng,
        location_label: meRes.data.location_label,
      })
      if (sRes.data.length > 0) {
        const originId = String(meRes.data.current_stand_id || sRes.data[0].id)
        setRouteForm((r) => ({ ...r, origin_stand_id: originId }))
        const rt = await api.post('/availability/routes/recommend', {
          origin_stand_id: Number(originId),
          destination_name: 'McGann District Hospital',
          traffic_mode: 'HEAVY',
        })
        setRouteData(rt.data)
      }
    } catch (err) {
      setError(getApiError(err, 'Failed to load driver live controls'))
    }
  }

  const refreshBookingsSilent = async () => {
    try {
      const [meRes, ridesRes, fbRes] = await Promise.all([
        api.get('/availability/driver/me'),
        api.get('/fares/driver/bookings'),
        api.get('/fares/driver/feedback'),
      ])
      setLiveStatus(meRes.data)
      setDriverRides(ridesRes.data)
      setDriverFeedback(fbRes.data)
    } catch {
      // ignore transient poll error
    }
  }

  useEffect(() => {
    loadAll()
    const timer = setInterval(refreshBookingsSilent, 4000)
    return () => clearInterval(timer)
  }, [])

  const updateAvailability = async (statusOverride = null, gpsCoords = null) => {
    setMsg('')
    setError('')
    try {
      const payload = {
        availability_status: statusOverride || availForm.availability_status,
        current_stand_id: availForm.current_stand_id ? Number(availForm.current_stand_id) : null,
        current_lat: gpsCoords ? gpsCoords.lat : Number(availForm.current_lat),
        current_lng: gpsCoords ? gpsCoords.lng : Number(availForm.current_lng),
        location_label: gpsCoords ? gpsCoords.label : availForm.location_label,
      }
      const res = await api.patch('/availability/driver/status', payload)
      setLiveStatus(res.data)
      setAvailForm((f) => ({
        ...f,
        availability_status: res.data.availability_status,
        current_lat: res.data.current_lat,
        current_lng: res.data.current_lng,
        location_label: res.data.location_label,
      }))
      setMsg(
        `Live map updated: ${res.data.reg_number} is now ${res.data.availability_status.replaceAll(
          '_',
          ' '
        )} at ${res.data.location_label}.`
      )
    } catch (err) {
      setError(getApiError(err, 'Could not update availability'))
    }
  }

  const syncGps = () => {
    if (!navigator.geolocation) {
      updateAvailability(null, {
        lat: 13.9308,
        lng: 75.5715,
        label: 'Live GPS • B.H. Road, Shivamogga',
      })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        updateAvailability(null, {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          label: 'Live Driver GPS',
        }),
      () =>
        updateAvailability(null, {
          lat: 13.9308,
          lng: 75.5715,
          label: 'Live GPS • B.H. Road, Shivamogga',
        }),
      { timeout: 3000 }
    )
  }

  const fetchRoutes = async (e) => {
    e?.preventDefault()
    setError('')
    try {
      const res = await api.post('/availability/routes/recommend', {
        origin_stand_id: routeForm.origin_stand_id ? Number(routeForm.origin_stand_id) : null,
        destination_name: routeForm.destination_name,
        traffic_mode: routeForm.traffic_mode,
      })
      setRouteData(res.data)
    } catch (err) {
      setError(getApiError(err, 'Route recommendation failed'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Driver Live Availability &amp; Smart Traffic Route Advisor
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Broadcast your live stand availability to passengers across Shivamogga and get traffic-aware
          Fastest, Shortest, and Alternative routes.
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

      {/* Driver Live Availability Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Car className="w-5 h-5 text-emerald-600" />
            Live Availability Broadcast{' '}
            {liveStatus && (
              <span className="px-2 py-0.5 rounded bg-amber-300 text-slate-950 font-plate text-xs">
                {liveStatus.reg_number}
              </span>
            )}
          </div>
          {liveStatus && <StatusBadge status={liveStatus.availability_status} />}
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quick Status Toggle
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { key: 'AVAILABLE', label: 'Available', active: 'bg-emerald-600 text-white' },
                { key: 'BUSY_ON_TRIP', label: 'Busy', active: 'bg-amber-500 text-slate-950' },
                { key: 'OFF_DUTY', label: 'Off Duty', active: 'bg-slate-700 text-white' },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => updateAvailability(st.key)}
                  className={`py-2 rounded-lg text-xs font-bold border transition ${
                    availForm.availability_status === st.key
                      ? `${st.active} border-transparent`
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Prepaid Stand
            </label>
            <select
              value={availForm.current_stand_id}
              onChange={(e) => {
                const s = stands.find((st) => String(st.id) === e.target.value)
                setAvailForm((f) => ({
                  ...f,
                  current_stand_id: e.target.value,
                  ...(s ? { current_lat: s.lat, current_lng: s.lng, location_label: s.name } : {}),
                }))
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {stands.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => updateAvailability()}
              className="flex-1 py-2 px-3 rounded-lg bg-navy-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              Update Stand Pin
            </button>
            <button
              type="button"
              onClick={syncGps}
              className="inline-flex items-center gap-1 py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              <Compass className="w-3.5 h-3.5" />
              Live GPS
            </button>
          </div>
        </div>
      </div>

      {/* Driver Assigned Prepaid Rides + OTP Verification + Earnings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <KeyRound className="w-5 h-5 text-indigo-600" />
            Live Assigned Prepaid Rides &amp; OTP Verification
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              AUTO-SYNC (4s)
            </span>
          </div>
          <div className="inline-flex items-center gap-3 text-xs bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-emerald-900">
            <span>
              Completed Rides: <strong>{driverRides.completed_count}</strong>
            </span>
            <span className="inline-flex items-center gap-0.5 font-bold">
              <IndianRupee className="w-3.5 h-3.5" />
              {driverRides.total_earnings} Settled by Staff Escrow
            </span>
          </div>
        </div>

        {/* Universal Driver OTP Verification Box (shows Passenger, Route & Staff Payment Status) */}
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!quickOtp.trim()) return
            setError('')
            setMsg('')
            try {
              const res = await api.post('/fares/driver/verify-otp', {
                ride_otp: quickOtp.trim(),
              })
              setVerifiedRide(res.data)
              setMsg(`OTP ${res.data.ride_otp} verified for ${res.data.booking_code}!`)
              loadAll()
            } catch (err) {
              setVerifiedRide(null)
              setError(getApiError(err, 'Invalid Ride OTP'))
            }
          }}
          className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <div className="text-xs font-bold text-indigo-950">
              Verify Passenger 4-Digit OTP (View Passenger, Route &amp; Staff Payment Status)
            </div>
            <div className="text-[11px] text-indigo-700">
              Enter the passenger&apos;s Ride OTP to confirm whether ₹1 fee + ride fare were paid to Staff.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={6}
              required
              placeholder="Enter 4-digit OTP"
              value={quickOtp}
              onChange={(e) => setQuickOtp(e.target.value.replace(/\D/g, ''))}
              className="w-36 px-3 py-2 text-sm border border-indigo-300 rounded-lg font-mono font-bold bg-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              Verify OTP &amp; View Details
            </button>
          </div>
        </form>

        {/* Verified Passenger, Route & Staff Payment Details Card */}
        {verifiedRide && (
          <div className="p-4 rounded-xl border-2 border-emerald-500 bg-emerald-50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                <span className="font-bold text-sm text-emerald-950">
                  OTP {verifiedRide.ride_otp} Verified — Ride Details ({verifiedRide.booking_code})
                </span>
                <StatusBadge status={verifiedRide.status} />
              </div>
              {verifiedRide.vehicle_reg_number && (
                <span className="px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-plate text-xs font-bold">
                  {verifiedRide.vehicle_reg_number}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs bg-white rounded-xl p-3 border border-emerald-200">
              <div>
                <div className="text-slate-500 font-semibold">Passenger Details</div>
                <div className="font-bold text-slate-900 mt-0.5">{verifiedRide.passenger_name}</div>
                <div className="text-slate-600 font-mono">{verifiedRide.passenger_phone}</div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold">Route Details</div>
                <div className="font-bold text-slate-900 mt-0.5">
                  {verifiedRide.pickup} → {verifiedRide.destination}
                </div>
                <div className="text-slate-600">
                  {verifiedRide.distance_km} km • {verifiedRide.is_night ? 'Night 1.5x' : 'Day Standard'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold">Payment to Prepaid Staff</div>
                <div
                  className={`font-extrabold mt-0.5 ${
                    verifiedRide.staff_payment_done ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {verifiedRide.staff_payment_done
                    ? `PAID TO STAFF (₹${verifiedRide.total_paid_to_staff})`
                    : 'PAYMENT PENDING'}
                </div>
                <div className="text-slate-600">
                  Fare ₹{verifiedRide.ride_fare_amount} + ₹{verifiedRide.staff_fee_paid} Staff Fee • Collect ₹0 from passenger
                </div>
              </div>
            </div>

            {['CONFIRMED', 'IN_PROGRESS'].includes(verifiedRide.status) && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.post(`/fares/booking/${verifiedRide.booking_code}/lifecycle`, {
                      action: 'COMPLETE',
                    })
                    setVerifiedRide((prev) => (prev ? { ...prev, status: 'COMPLETED' } : prev))
                    setMsg(`Ride ${verifiedRide.booking_code} completed! Settled via Staff Escrow.`)
                    loadAll()
                  } catch (err) {
                    setError(getApiError(err, 'Could not complete ride'))
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <CheckCircle2 className="w-4 h-4" />
                Complete Trip
              </button>
            )}
          </div>
        )}

        {driverRides.bookings.some((b) => b.status === 'CONFIRMED') && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-center justify-between">
            <span>
              Incoming Prepaid Auto Ride Assigned! Enter the passenger&apos;s 4-digit OTP below to start the trip.
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]">LIVE</span>
          </div>
        )}

        {driverRides.bookings.length === 0 ? (
          <p className="text-xs text-slate-500">
            No prepaid rides assigned yet. Keep your status <strong>AVAILABLE</strong> to receive
            instant prepaid bookings.
          </p>
        ) : (
          <div className="space-y-2.5">
            {driverRides.bookings.map((b) => (
              <div
                key={b.booking_code}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900">
                      {b.booking_code}
                    </span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="text-slate-700">
                    Passenger: <strong>{b.passenger_name}</strong> ({b.passenger_phone}) •{' '}
                    {b.pickup} → <strong>{b.destination}</strong> ({b.distance_km} km)
                  </div>
                  <div className="font-bold text-emerald-700">
                    Staff Payment:{' '}
                    {b.staff_payment_done
                      ? `DONE (₹${b.ride_fare_amount} + ₹${b.staff_fee_paid ?? 1} = ₹${b.total_paid_to_staff ?? b.ride_fare_amount + 1})`
                      : 'PENDING'}{' '}
                    •{' '}
                    <span className="text-slate-700">
                      {b.status === 'COMPLETED'
                        ? 'Settled to Driver by Staff'
                        : 'Collect ₹0 from passenger'}
                    </span>
                  </div>
                </div>

                {b.status === 'CONFIRMED' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="4-digit OTP"
                      value={otpMap[b.booking_code] || ''}
                      onChange={(e) =>
                        setOtpMap({ ...otpMap, [b.booking_code]: e.target.value })
                      }
                      className="w-28 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setError('')
                        setMsg('')
                        try {
                          const res = await api.post(`/fares/booking/${b.booking_code}/verify-start`, {
                            ride_otp: otpMap[b.booking_code] || '',
                          })
                          setVerifiedRide(res.data)
                          setMsg(`OTP verified! Ride ${b.booking_code} started.`)
                          loadAll()
                        } catch (err) {
                          setError(getApiError(err, 'Invalid Ride OTP'))
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      Verify OTP &amp; Start
                    </button>
                  </div>
                )}

                {b.status === 'IN_PROGRESS' && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError('')
                      try {
                        await api.post(`/fares/booking/${b.booking_code}/lifecycle`, {
                          action: 'COMPLETE',
                        })
                        setMsg(`Ride ${b.booking_code} completed! Auto is now AVAILABLE.`)
                        loadAll()
                      } catch (err) {
                        setError(getApiError(err, 'Could not complete ride'))
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Complete Trip
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Passenger Ratings & Feedback Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-slate-900 text-sm">
            Passenger Ratings &amp; Feedback
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold">
            ★ {driverFeedback.avg_rating} / 5.0 ({driverFeedback.total_reviews} Reviews)
          </span>
        </div>
        {driverFeedback.reviews.length === 0 ? (
          <p className="text-xs text-slate-500">
            Passenger star ratings &amp; comments appear here after completed trips.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2.5">
            {driverFeedback.reviews.slice(0, 4).map((rev, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-900">
                  <span>{rev.passenger_name}</span>
                  <span className="text-amber-600">{'★'.repeat(rev.rating)} ({rev.rating}/5)</span>
                </div>
                {rev.tags && <div className="text-emerald-700 font-medium">{rev.tags}</div>}
                {rev.comment && <div className="text-slate-600">&ldquo;{rev.comment}&rdquo;</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Smart Route Recommendation */}
      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <div className="space-y-4">
          <form
            onSubmit={fetchRoutes}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between font-bold text-slate-900">
              <span className="flex items-center gap-2">
                <Route className="w-5 h-5 text-indigo-600" />
                Smart Route Planner
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                Max 10 km Limit
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Origin Stand
              </label>
              <select
                value={routeForm.origin_stand_id}
                onChange={(e) => setRouteForm({ ...routeForm, origin_stand_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {stands.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Destination
              </label>
              <select
                value={routeForm.destination_name}
                onChange={(e) => setRouteForm({ ...routeForm, destination_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {DESTINATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Live Traffic Condition
              </label>
              <select
                value={routeForm.traffic_mode}
                onChange={(e) => setRouteForm({ ...routeForm, traffic_mode: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AUTO">Auto-Detect (IST Time)</option>
                <option value="LOW">Low Traffic</option>
                <option value="MODERATE">Moderate Traffic</option>
                <option value="HEAVY">Heavy Peak Traffic</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-4 h-4" />
              Get Fastest, Shortest &amp; Alt Routes
            </button>
          </form>

          {/* Route Option Cards */}
          {routeData && (
            <div className="space-y-2.5">
              {routeData.routes.map((rt) => (
                <div
                  key={rt.route_type}
                  className={`p-3.5 rounded-xl border-2 bg-white shadow-sm space-y-1 ${
                    rt.recommended ? 'border-emerald-500' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900 flex items-center gap-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: rt.color }}
                      />
                      {rt.title}
                    </span>
                    {rt.recommended && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <Zap className="w-3 h-3" /> BEST
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600">{rt.corridor}</div>
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span>
                      <strong>{rt.distance_km} km</strong> •{' '}
                      <strong className="text-indigo-700">{rt.estimated_mins} min</strong>
                    </span>
                    <StatusBadge status={rt.traffic_level} />
                  </div>
                  <div className="text-[11px] text-slate-500">{rt.reason}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Route Map */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              <strong>Green:</strong> Fastest Route • <strong>Blue:</strong> Shortest Route •{' '}
              <strong>Amber Dashed:</strong> Alternative Corridor
            </span>
            {routeData && (
              <span className="font-semibold">
                Traffic: <StatusBadge status={routeData.traffic_condition} />
              </span>
            )}
          </div>
          <ShivamoggaMap
            stands={stands}
            routes={routeData?.routes || []}
            liveAutos={
              liveStatus
                ? [
                    {
                      vehicle_id: liveStatus.vehicle_id,
                      reg_number: liveStatus.reg_number,
                      availability_status: liveStatus.availability_status,
                      lat: liveStatus.current_lat,
                      lng: liveStatus.current_lng,
                      location_label: liveStatus.location_label,
                      night_duty_authorized: true,
                    },
                  ]
                : []
            }
            heightClass="h-[460px]"
          />
        </div>
      </div>
    </div>
  )
}
