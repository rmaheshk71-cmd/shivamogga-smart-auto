import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  Calculator,
  Car,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Printer,
  QrCode,
  Receipt,
  Search,
  Star,
  Sun,
  XCircle,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import RazorpayTestModal from '../../components/RazorpayTestModal'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

const FALLBACK_LANDMARKS = [
  { name: 'McGann District Hospital', lat: 13.9344, lng: 75.5656 },
  { name: 'Shivamogga Town Railway Station', lat: 13.9325, lng: 75.5768 },
  { name: 'KSRTC Bus Stand', lat: 13.9308, lng: 75.5715 },
  { name: 'Private Bus Stand', lat: 13.9281, lng: 75.5698 },
  { name: 'Sahyadri College', lat: 13.9197, lng: 75.5744 },
  { name: 'Vidyanagar Circle', lat: 13.9412, lng: 75.5588 },
  { name: 'Gopala Bus Stop', lat: 13.9445, lng: 75.5522 },
  { name: 'Alkola Circle', lat: 13.938, lng: 75.5535 },
  { name: 'Nidige Industrial Area', lat: 13.905, lng: 75.629 },
  { name: 'Sogane Airport Terminal', lat: 13.882, lng: 75.618 },
]

function estimateRoadKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  const straight = 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  if (straight < 0.25) return 1.2
  return Number(Math.max(0.8, straight * 1.28).toFixed(2))
}

export default function FareCalculatorPage() {
  const { user } = useAuth()
  const [stands, setStands] = useState([])
  const [rule, setRule] = useState(null)

  // Step 1 Inputs
  const [landmarks, setLandmarks] = useState(FALLBACK_LANDMARKS)
  const [placeQuery, setPlaceQuery] = useState('')
  const [osmPlaces, setOsmPlaces] = useState([])
  const [searchingPlaces, setSearchingPlaces] = useState(false)
  const [maxRadiusKm, setMaxRadiusKm] = useState(10)
  const [standId, setStandId] = useState('')
  const [destination, setDestination] = useState('McGann District Hospital')
  const [dropCoords, setDropCoords] = useState({ lat: 13.9344, lng: 75.5656 })
  const [waitingMinutes, setWaitingMinutes] = useState('0')
  const [nightMode, setNightMode] = useState('AUTO') // AUTO, DAY, NIGHT

  // State across the 3 streamlined steps
  const [estimate, setEstimate] = useState(null) // Step 1
  const [booking, setBooking] = useState(null) // Step 3 (Confirmed Receipt + Auto + OTP)
  const [passengerName, setPassengerName] = useState(user?.name || '')
  const [guardianPhone, setGuardianPhone] = useState('')
  const [guardianConsent, setGuardianConsent] = useState(false)
  const [lifecycleMsg, setLifecycleMsg] = useState('')
  const [rating, setRating] = useState(5)
  const [selectedTags, setSelectedTags] = useState(['Polite Driver', 'Staff-Escrow Followed'])
  const [feedbackComment, setFeedbackComment] = useState('')
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false)

  // Single Combined Razorpay TEST Modal State (Fare + ₹1 Staff Fee)
  const [rzpOrder, setRzpOrder] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/stands').then((r) => {
      setStands(r.data)
      if (r.data.length > 0) setStandId(String(r.data[0].id))
    })
    api.get('/fares/rules').then((r) => setRule(r.data)).catch(() => {})
    api
      .get('/fares/landmarks')
      .then((r) => {
        if (r.data?.landmarks?.length) setLandmarks(r.data.landmarks)
        if (r.data?.max_radius_km) setMaxRadiusKm(r.data.max_radius_km)
      })
      .catch(() => {})
    try {
      const active = JSON.parse(localStorage.getItem('smg_active_ride') || 'null')
      if (active?.booking_code) {
        api
          .get(`/fares/booking/${active.booking_code}`)
          .then((r) => {
            if (['CONFIRMED', 'IN_PROGRESS'].includes(r.data?.status)) {
              setBooking(r.data)
            } else {
              localStorage.removeItem('smg_active_ride')
            }
          })
          .catch(() => {})
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  // Open place search via OpenStreetMap Nominatim (beyond curated stands & places)
  useEffect(() => {
    const q = placeQuery.trim()
    if (q.length < 3) {
      setOsmPlaces([])
      return undefined
    }
    const timer = setTimeout(async () => {
      setSearchingPlaces(true)
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&bounded=1&viewbox=75.46,14.01,75.67,13.84&q=${encodeURIComponent(
          `${q}, Shivamogga, Karnataka`
        )}`
        const resp = await fetch(url, { headers: { Accept: 'application/json' } })
        if (resp.ok) {
          const items = await resp.json()
          setOsmPlaces(
            items.map((it) => ({
              name: it.display_name.split(',').slice(0, 2).join(', '),
              area: 'Shivamogga Map Search',
              lat: Number(Number(it.lat).toFixed(5)),
              lng: Number(Number(it.lon).toFixed(5)),
              category: 'OSM_SEARCH',
            }))
          )
        }
      } catch {
        // Offline / rate-limited -> curated registered stands & places remain searchable
      } finally {
        setSearchingPlaces(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [placeQuery])

  // Sync active ride plate to localStorage so SOS auto-fills vehicle registration automatically
  useEffect(() => {
    try {
      if (booking && ['CONFIRMED', 'IN_PROGRESS'].includes(booking.status) && booking.vehicle_reg_number) {
        localStorage.setItem(
          'smg_active_ride',
          JSON.stringify({
            booking_code: booking.booking_code,
            receipt_code: booking.receipt_code,
            vehicle_reg_number: booking.vehicle_reg_number,
            status: booking.status,
          })
        )
      } else if (booking && ['COMPLETED', 'CANCELLED'].includes(booking.status)) {
        localStorage.removeItem('smg_active_ride')
      }
    } catch {
      // ignore storage errors
    }
  }, [booking?.booking_code, booking?.status, booking?.vehicle_reg_number])

  // Live 3-second sync for confirmed/active ride (reveals Uber/Ola live map once Driver enters OTP)
  useEffect(() => {
    if (!booking?.booking_code || !['CONFIRMED', 'IN_PROGRESS'].includes(booking.status)) {
      return undefined
    }
    const timer = setInterval(async () => {
      try {
        const res = await api.get(`/fares/booking/${booking.booking_code}`)
        setBooking((prev) =>
          prev
            ? {
                ...prev,
                status: res.data.status,
                otp_verified: res.data.otp_verified,
                live_map: res.data.live_map,
                feedback: res.data.feedback || prev.feedback,
                vehicle_reg_number: res.data.vehicle_reg_number || prev.vehicle_reg_number,
                driver_name: res.data.driver_name || prev.driver_name,
              }
            : prev
        )
      } catch {
        // ignore transient poll error
      }
    }, 3000)
    return () => clearInterval(timer)
  }, [booking?.booking_code, booking?.status])

  const selectedStand = stands.find((s) => String(s.id) === String(standId))
  const autoDistanceKm =
    selectedStand && dropCoords
      ? estimateRoadKm(selectedStand.lat, selectedStand.lng, dropCoords.lat, dropCoords.lng)
      : 1.5
  const exceedsLimit = autoDistanceKm > maxRadiusKm

  // STEP 1: Calculate Estimate ONLY (server auto-computes road distance & enforces 10 km limit)
  const handleCalculateEstimate = async (e) => {
    e.preventDefault()
    if (exceedsLimit) {
      setError(`Auto-rickshaw prepaid service is capped at ${maxRadiusKm} km from the pickup stand (selected drop is ${autoDistanceKm} km).`)
      return
    }
    setLoading(true)
    setError('')
    setEstimate(null)
    setBooking(null)
    try {
      const res = await api.post('/fares/estimate', {
        stand_id: Number(standId),
        destination,
        drop_lat: dropCoords?.lat ?? null,
        drop_lng: dropCoords?.lng ?? null,
        waiting_minutes: Number(waitingMinutes) || 0,
        is_night: nightMode === 'AUTO' ? null : nightMode === 'NIGHT',
      })
      setEstimate(res.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to calculate fare estimate'))
    } finally {
      setLoading(false)
    }
  }

  // STEP 2: Pay Combined (Official Auto Fare + ₹1 Staff Fee) Once to Prepaid Staff
  const startCombinedStaffPayment = async () => {
    if (!estimate) return
    setError('')
    const trimmedGuardian = guardianPhone.trim()
    if (trimmedGuardian) {
      if (!/^[6-9]\d{9}$/.test(trimmedGuardian)) {
        setError('Parent/Guardian mobile number must be a valid 10-digit Indian number starting with 6-9.')
        return
      }
      if (!guardianConsent) {
        setError('Please check the consent box to share your ride details with your Parent/Guardian.')
        return
      }
    }
    setLoading(true)
    try {
      const res = await api.post('/fares/combined-booking/create-order', {
        estimate_code: estimate.estimate_code,
      })
      setRzpOrder(res.data)
    } catch (err) {
      setError(getApiError(err, 'Could not initiate combined Staff Razorpay payment'))
    } finally {
      setLoading(false)
    }
  }

  // STEP 3: Server-side Single Verification -> Official Receipt + Guaranteed Confirmed Auto + OTP
  const handleRazorpaySuccess = async (rzpPayload) => {
    setError('')
    const res = await api.post('/fares/combined-booking/verify', {
      estimate_code: estimate.estimate_code,
      razorpay_order_id: rzpPayload.razorpay_order_id,
      razorpay_payment_id: rzpPayload.razorpay_payment_id,
      razorpay_signature: rzpPayload.razorpay_signature,
      passenger_name: passengerName.trim() || user?.name || 'Passenger',
      passenger_phone: user?.phone || null,
      drop_lat: dropCoords?.lat ?? null,
      drop_lng: dropCoords?.lng ?? null,
      guardian_phone: guardianPhone.trim() || null,
      guardian_consent: guardianConsent,
    })
    setBooking(res.data)
    setLifecycleMsg('')
    setRzpOrder(null)
  }

  const handleSubmitFeedback = async (e) => {
    e.preventDefault()
    if (!booking?.booking_code) return
    setFeedbackSubmitting(true)
    setError('')
    try {
      const res = await api.post(`/fares/booking/${booking.booking_code}/feedback`, {
        rating,
        tags: selectedTags.join(', '),
        comment: feedbackComment.trim() || null,
        passenger_name: booking.passenger_name,
      })
      setBooking((prev) => (prev ? { ...prev, feedback: res.data } : prev))
    } catch (err) {
      setError(getApiError(err, 'Could not save ride feedback'))
    } finally {
      setFeedbackSubmitting(false)
    }
  }

  const handleBookingLifecycle = async (action) => {
    if (!booking?.booking_code) return
    setError('')
    try {
      const res = await api.post(`/fares/booking/${booking.booking_code}/lifecycle`, { action })
      setBooking((prev) => (prev ? { ...prev, status: res.data.status } : prev))
      setLifecycleMsg(`${res.data.message}. Guardian live tracking has been stopped.`)
    } catch (err) {
      setError(getApiError(err, 'Failed to update ride status'))
    }
  }

  const buildWhatsAppShareUrl = () => {
    if (!booking?.guardian_phone || !booking?.tracking_url) return '#'
    const text = [
      `Shivamogga Smart Auto Ride Alert`,
      `Passenger: ${booking.passenger_name}`,
      `Auto: ${booking.vehicle_reg_number}`,
      `Driver: ${booking.driver_name}`,
      `Route: ${booking.pickup} -> ${booking.destination}`,
      `Track Live (OTP ${booking.ride_otp}): ${booking.tracking_url}`,
    ].join('\n')
    return `https://wa.me/91${booking.guardian_phone}?text=${encodeURIComponent(text)}`
  }

  const currentStep = booking ? 3 : estimate ? 2 : 1

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="no-print">
        <h1 className="text-2xl font-bold text-slate-900">
          Prepaid Auto Fare Booking &amp; Staff Receipt
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          <strong>Single-Step Staff Escrow:</strong> Pay the <strong>auto fare + ₹1 starting fee together</strong> directly to{' '}
          <strong>Traffic Police Prepaid Staff</strong> (₹0 paid to rickshaw driver) and get your{' '}
          <strong>Confirmed Auto + 4-digit OTP</strong> immediately.
        </p>
      </div>

      {/* 3-Step Progress Bar */}
      <div className="no-print grid grid-cols-3 gap-2 text-center">
        {[
          { n: 1, label: '1. Auto-Calculate Fare' },
          { n: 2, label: '2. Pay (Fare + ₹1) to Staff' },
          { n: 3, label: '3. Confirmed Auto + OTP' },
        ].map((st) => (
          <div
            key={st.n}
            className={`py-2 px-2 rounded-lg text-xs font-bold border ${
              currentStep >= st.n
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-400 border-slate-200'
            }`}
          >
            {st.label}
          </div>
        ))}
      </div>

      {rule && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap gap-6 text-xs sm:text-sm text-amber-950">
          <div>
            <strong>Base Fare:</strong> ₹{rule.base_fare} (first {rule.base_km} km)
          </div>
          <div>
            <strong>Per km Rate:</strong> ₹{rule.per_km_rate}/km
          </div>
          <div>
            <strong>Night Surcharge:</strong> {rule.night_multiplier}x ({rule.night_start_hour}:00 –{' '}
            {rule.night_end_hour}:00)
          </div>
          <div>
            <strong>Waiting Charge:</strong> ₹{rule.waiting_charge_per_15m} / 15 min
          </div>
          <div className="text-emerald-800 font-bold">
            Max Service Limit: {maxRadiusKm} km from stand
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        {/* STEP 1: Pickup & Drop -> Fare Estimate Form */}
        <form
          onSubmit={handleCalculateEstimate}
          className="no-print bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Calculator className="w-5 h-5 text-amber-600" />
            Step 1: Enter Pickup &amp; Drop for Fare Estimate
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Pickup Prepaid Auto Stand
            </label>
            <select
              value={standId}
              onChange={(e) => setStandId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {stands.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.area})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Search Any Registered Stand or Place in Shivamogga (or click map below)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                placeholder="Type any stand, college, hospital, road, or colony (e.g. PESITM, Gopi Circle, Vidyanagar...)"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-50 focus:bg-white"
              />
            </div>
            {(placeQuery.trim().length > 0 || landmarks.length > 0) && (
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                {[
                  ...landmarks.filter(
                    (l) =>
                      !placeQuery.trim() ||
                      l.name.toLowerCase().includes(placeQuery.trim().toLowerCase()) ||
                      (l.area || '').toLowerCase().includes(placeQuery.trim().toLowerCase())
                  ),
                  ...osmPlaces,
                ]
                  .slice(0, 10)
                  .map((p, idx) => (
                    <button
                      key={`${p.name}-${idx}`}
                      type="button"
                      onClick={() => {
                        setDestination(p.name)
                        setDropCoords({ lat: p.lat, lng: p.lng })
                        setPlaceQuery(p.name)
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-800 truncate">{p.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {p.category === 'PREPAID_STAND'
                          ? 'Stand'
                          : p.category === 'OSM_SEARCH'
                          ? 'Map Search'
                          : 'Place'}
                      </span>
                    </button>
                  ))}
                {searchingPlaces && (
                  <div className="px-3 py-1.5 text-[11px] text-slate-500">
                    Searching Shivamogga places on OpenStreetMap...
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Drop Destination Label
              </label>
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Auto-Calculated Road Distance
              </label>
              <div
                className={`px-3 py-2 text-sm rounded-lg border font-bold flex items-center justify-between ${
                  exceedsLimit
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5" />
                  {autoDistanceKm} km
                </span>
                <span className="text-[11px] font-semibold">
                  {exceedsLimit ? `Exceeds ${maxRadiusKm} km!` : `Max ${maxRadiusKm} km`}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold">
                <MapPin className="w-3.5 h-3.5 text-rose-600" />
                Click map anywhere within green {maxRadiusKm} km ring to set drop pin
              </span>
              {dropCoords && (
                <span className="font-mono text-slate-500">
                  {dropCoords.lat.toFixed(4)}, {dropCoords.lng.toFixed(4)}
                </span>
              )}
            </div>
            <ShivamoggaMap
              stands={selectedStand ? [selectedStand] : stands}
              dropPin={dropCoords ? { ...dropCoords, label: destination } : null}
              radiusCenter={
                selectedStand
                  ? { lat: selectedStand.lat, lng: selectedStand.lng, radiusMeters: maxRadiusKm * 1000 }
                  : null
              }
              onSelectCoords={(lat, lng) => {
                setDropCoords({ lat, lng })
                setDestination(`Pinned Drop (${lat.toFixed(4)}, ${lng.toFixed(4)})`)
              }}
              heightClass="h-48"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Waiting Time (minutes)
              </label>
              <input
                type="number"
                min="0"
                max="240"
                value={waitingMinutes}
                onChange={(e) => setWaitingMinutes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Time Tariff Mode
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: 'AUTO', label: 'Auto' },
                  { key: 'DAY', label: 'Day', icon: Sun },
                  { key: 'NIGHT', label: '1.5x', icon: Moon },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setNightMode(m.key)}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold border transition ${
                      nightMode === m.key
                        ? 'bg-navy-900 text-white border-navy-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || exceedsLimit}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition disabled:opacity-50"
          >
            {exceedsLimit
              ? `Route Exceeds ${maxRadiusKm} km Auto Limit`
              : loading
              ? 'Calculating...'
              : 'Get Fare Estimate (Step 1)'}
          </button>
        </form>

        {/* RIGHT PANEL: Step 2 Combined Staff Payment -> Step 3 Confirmed Auto + OTP */}
        <div className="space-y-4">
          {!estimate && !booking && (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-400 space-y-2 shadow-sm">
              <Receipt className="w-10 h-10 mx-auto opacity-50" />
              <p className="text-sm">
                Pick a stand &amp; drop location (max {maxRadiusKm} km) to see your official auto fare + ₹1 Staff Fee and book in one payment.
              </p>
            </div>
          )}

          {/* STEP 2 OUTPUT: Combined Fare + ₹1 Staff Fee -> Single Payment */}
          {estimate && !booking && (
            <div className="bg-white border-2 border-emerald-400 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-bold uppercase">
                    STEP 2: PAY TOGETHER TO PREPAID STAFF
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-900 mt-1">
                    {estimate.pickup} → {estimate.destination}
                  </h2>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Total Payable to Staff</div>
                  <div className="text-2xl font-extrabold text-emerald-700">
                    ₹{(estimate.total_payable_to_staff ?? estimate.estimated_fare + 1).toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 rounded-lg p-3.5 space-y-1.5 text-xs border border-slate-200">
                <div className="flex justify-between">
                  <span className="text-slate-600">Distance / Tariff</span>
                  <span>
                    {estimate.distance_km} km ({estimate.is_night ? 'Night 1.5x' : 'Day Standard'})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Base Fare</span>
                  <span>₹{estimate.base_fare.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Additional Distance Fare</span>
                  <span>₹{estimate.distance_fare.toFixed(2)}</span>
                </div>
                {estimate.is_night && (
                  <div className="flex justify-between text-indigo-700 font-semibold">
                    <span>Night Surcharge</span>
                    <span>+ ₹{estimate.night_surcharge.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-800 font-semibold pt-1 border-t border-slate-200">
                  <span>Prepaid Staff Starting Fee (Non-refundable)</span>
                  <span>+ ₹{(estimate.staff_fee_inr ?? 1).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-800 font-extrabold text-sm pt-1 border-t border-slate-200">
                  <span>Total Payable to Prepaid Staff</span>
                  <span>
                    ₹{(estimate.total_payable_to_staff ?? estimate.estimated_fare + 1).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">
                  Passenger Info &amp; Optional WhatsApp Guardian Sharing
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="Passenger Name"
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                    <span className="px-2.5 py-2 text-xs font-bold text-slate-600 bg-slate-100 border-r border-slate-200">
                      +91
                    </span>
                    <input
                      type="tel"
                      maxLength={10}
                      placeholder="Guardian mobile (optional)"
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 px-2.5 py-2 text-xs focus:outline-none font-mono"
                    />
                  </div>
                </div>
                <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardianConsent}
                    onChange={(e) => setGuardianConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I consent to share my name, auto number, driver name, pickup/drop route, and
                    live ride location link with my Parent/Guardian via WhatsApp.
                  </span>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-medium">
                <strong>Direct to Staff Escrow (₹0 to Driver):</strong> Both your{' '}
                <strong>₹{estimate.estimated_fare.toFixed(2)} ride fare</strong> and{' '}
                <strong>₹1 starting fee</strong> are paid together to Traffic Police Prepaid Staff.
                Your auto &amp; 4-digit OTP are confirmed immediately.
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={startCombinedStaffPayment}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm transition disabled:opacity-50"
              >
                {loading
                  ? 'Creating Order...'
                  : `Pay Total ₹${(
                      estimate.total_payable_to_staff ?? estimate.estimated_fare + 1
                    ).toFixed(2)} to Prepaid Staff & Confirm Auto`}
              </button>
            </div>
          )}

          {/* STEP 3 OUTPUT: Confirmed Receipt + Auto + OTP */}
          {booking && (
            <div className="bg-gradient-to-br from-navy-900 to-emerald-950 text-white rounded-2xl p-6 shadow-lg border border-emerald-500 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 uppercase">
                    <CheckCircle2 className="w-4 h-4" />
                    Prepaid Auto {booking.status}
                  </div>
                  <div className="text-xl font-mono font-extrabold mt-1">
                    {booking.booking_code}
                  </div>
                  <div className="text-xs text-slate-300">
                    Receipt: {booking.receipt_code} • {booking.govt_fee_label}
                  </div>
                </div>
                <div className="bg-white p-2 rounded-xl text-center">
                  <QRCodeSVG value={booking.verification_qr_url} size={86} />
                  <div className="text-[10px] font-bold text-slate-800 mt-1">Verify Auto QR</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-white/10 rounded-xl p-4">
                <div>
                  <div className="text-xs text-slate-300">Assigned Auto Number</div>
                  <div className="inline-block mt-1 px-3 py-1 rounded bg-amber-300 text-slate-950 font-plate font-extrabold text-base">
                    {booking.vehicle_reg_number}
                  </div>
                  <div className="text-xs text-slate-200 mt-1 flex items-center gap-1">
                    <Car className="w-3.5 h-3.5" /> {booking.driver_name}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-300 flex items-center justify-end gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-amber-300" /> Ride Start OTP
                  </div>
                  <div className="text-3xl font-mono font-extrabold tracking-widest text-amber-300 mt-1">
                    {booking.ride_otp}
                  </div>
                  <div className="text-[11px] text-emerald-300 font-semibold">
                    Paid to Staff Escrow: ₹
                    {(booking.total_paid_to_staff ?? booking.ride_fare_paid + 1).toFixed(2)} (Fare ₹
                    {booking.ride_fare_paid} + ₹1 Staff Fee • ₹0 to Driver)
                  </div>
                </div>
              </div>

              {/* WhatsApp Guardian Sharing */}
              {booking.tracking_url && (
                <div className="bg-emerald-900/50 border border-emerald-400/40 rounded-xl p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={buildWhatsAppShareUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Share with Guardian on WhatsApp
                    </a>
                    <Link
                      to={`/track/${booking.tracking_token}`}
                      target="_blank"
                      className="text-xs underline text-amber-300 font-semibold"
                    >
                      Preview Guardian Link →
                    </Link>
                  </div>
                  <p className="text-[11px] text-slate-200">
                    Clicking opens WhatsApp with your pre-filled ride message &amp; tracking link —{' '}
                    <strong>you must tap Send in WhatsApp</strong> to deliver it to +91{' '}
                    {booking.guardian_phone}.
                  </p>
                </div>
              )}

              {lifecycleMsg && (
                <div className="p-2.5 rounded-lg bg-white/15 text-xs text-amber-200 font-semibold">
                  {lifecycleMsg}
                </div>
              )}

              {/* Uber / Ola Style Live Map shown while travelling (CONFIRMED -> IN_PROGRESS live movement -> COMPLETED) */}
              {booking.live_map && ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status) && (
                <div className="bg-white text-slate-900 rounded-xl p-3.5 space-y-2.5 border border-emerald-300">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-emerald-800 inline-flex items-center gap-1.5">
                      <Navigation className="w-4 h-4 text-emerald-600 animate-pulse" />
                      {booking.status === 'COMPLETED'
                        ? 'Trip Completed — Route Summary'
                        : booking.status === 'IN_PROGRESS'
                        ? 'LIVE TRIP TRACKING — Travelling Now (Driver Verified OTP)'
                        : 'Live Route Map — Auto Ready (Waiting for Driver OTP)'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      {booking.status === 'COMPLETED'
                        ? 'Arrived (100%)'
                        : booking.status === 'CONFIRMED'
                        ? 'At Pickup Stand'
                        : `ETA ~${booking.live_map.eta_mins} min • ${booking.live_map.progress_pct}%`}
                    </span>
                  </div>
                  <ShivamoggaMap
                    stands={[
                      {
                        id: 'pickup',
                        name: `Pickup: ${booking.live_map.pickup.name}`,
                        area: 'Prepaid Stand',
                        lat: booking.live_map.pickup.lat,
                        lng: booking.live_map.pickup.lng,
                        status: 'ACTIVE',
                        capacity: 20,
                      },
                    ]}
                    dropPin={{
                      lat: booking.live_map.drop.lat,
                      lng: booking.live_map.drop.lng,
                      label: booking.live_map.drop.name,
                    }}
                    liveAutos={[
                      {
                        vehicle_id: 'active-auto',
                        reg_number: booking.live_map.live_auto.reg_number,
                        availability_status: booking.status === 'IN_PROGRESS' ? 'BUSY_ON_TRIP' : 'AVAILABLE',
                        lat: booking.live_map.live_auto.lat,
                        lng: booking.live_map.live_auto.lng,
                        location_label:
                          booking.status === 'IN_PROGRESS'
                            ? `En route → ${booking.destination}`
                            : `Ready at ${booking.pickup}`,
                        night_duty_authorized: true,
                      },
                    ]}
                    routes={[
                      {
                        route_type: 'FASTEST',
                        title: `${booking.pickup} → ${booking.destination}`,
                        corridor: `Live Auto ${booking.vehicle_reg_number}`,
                        distance_km: booking.distance_km,
                        estimated_mins: booking.live_map.eta_mins,
                        traffic_level: booking.status === 'IN_PROGRESS' ? 'LIVE' : 'STANDBY',
                        color: '#059669',
                        recommended: true,
                        polyline: booking.live_map.polyline,
                      },
                    ]}
                    heightClass="h-60"
                  />
                </div>
              )}

              {/* Passenger Ride Feedback & Star Rating */}
              {['IN_PROGRESS', 'COMPLETED'].includes(booking.status) && (
                <div className="bg-white/10 border border-white/20 rounded-xl p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-amber-300" />
                    {booking.status === 'COMPLETED'
                      ? 'Ride Completed — Rate Your Driver & Staff-Escrow Experience'
                      : 'Rate Your Ride & Staff-Escrow Experience'}
                  </div>
                  {booking.feedback ? (
                    <div className="text-xs text-emerald-200 space-y-1">
                      <div className="font-bold">
                        Thank you! Submitted Rating: {'★'.repeat(booking.feedback.rating)} ({booking.feedback.rating}/5)
                      </div>
                      {booking.feedback.tags && <div>Tags: {booking.feedback.tags}</div>}
                      {booking.feedback.comment && <div>&ldquo;{booking.feedback.comment}&rdquo;</div>}
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitFeedback} className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setRating(num)}
                            className={`p-1 rounded transition ${
                              rating >= num ? 'text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            <Star className={`w-5 h-5 ${rating >= num ? 'fill-amber-300' : ''}`} />
                          </button>
                        ))}
                        <span className="text-xs text-slate-200 ml-1">{rating}/5 Stars</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {['Polite Driver', 'Clean Auto', 'Staff-Escrow Followed', 'Safe Driving'].map((tag) => {
                          const active = selectedTags.includes(tag)
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() =>
                                setSelectedTags((prev) =>
                                  prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
                                )
                              }
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                active
                                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                                  : 'bg-white/10 text-slate-200 border-white/25'
                              }`}
                            >
                              {tag}
                            </button>
                          )
                        })}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Optional ride feedback..."
                          value={feedbackComment}
                          onChange={(e) => setFeedbackComment(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white text-slate-900"
                        />
                        <button
                          type="submit"
                          disabled={feedbackSubmitting}
                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold"
                        >
                          {feedbackSubmitting ? 'Saving...' : 'Submit Feedback'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span>Ride Txn: {booking.ride_transaction_id}</span>
                <div className="flex flex-wrap gap-2">
                  {['CONFIRMED', 'IN_PROGRESS'].includes(booking.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBookingLifecycle('COMPLETE')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                      >
                        Complete Ride
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBookingLifecycle('CANCEL')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel Ride
                      </button>
                    </>
                  )}
                  {['COMPLETED', 'CANCELLED'].includes(booking.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBooking(null)
                        setEstimate(null)
                        setLifecycleMsg('')
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                    >
                      + Book Another Ride
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Receipt
                  </button>
                  <Link
                    to={`/verify/${booking.verification_qr_token}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Open Driver QR
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Razorpay TEST Checkout Modal */}
      <RazorpayTestModal
        open={Boolean(rzpOrder)}
        order={rzpOrder}
        title="Pay Fare + ₹1 Starting Fee to Prepaid Staff"
        description={
          estimate
            ? `Estimate ${estimate.estimate_code} — ${estimate.pickup} → ${estimate.destination}`
            : ''
        }
        noticeText={rzpOrder?.refund_notice}
        onSuccess={handleRazorpaySuccess}
        onClose={() => setRzpOrder(null)}
      />
    </div>
  )
}
