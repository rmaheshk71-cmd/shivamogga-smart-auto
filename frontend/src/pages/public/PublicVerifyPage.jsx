import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Award, Lock, Moon, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import QRScannerWidget from '../../components/QRScannerWidget'
import SOSButtonModal from '../../components/SOSButtonModal'
import StatusBadge from '../../components/StatusBadge'

export default function PublicVerifyPage() {
  const { token } = useParams()
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sosOpen, setSosOpen] = useState(false)

  const verifyToken = async (rawToken) => {
    setLoading(true)
    setError('')
    try {
      let clean = rawToken.trim()
      if (clean.includes('/verify/')) {
        clean = clean.split('/verify/').pop().replace(/^\/+|\/+$/g, '')
      }
      const res = await api.get(`/verify/${encodeURIComponent(clean)}`)
      setResult(res.data)
    } catch (err) {
      setError(getApiError(err, 'Verification failed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) {
      verifyToken(token)
    }
  }, [token])

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Public Auto-Rickshaw QR Verification
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Verify driver authorization and Night-Duty Permit validity before boarding. Citizen scan
          protects privacy by hiding personal phone numbers and addresses.
        </p>
      </div>

      <QRScannerWidget onTokenDetected={verifyToken} />

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500">
          Verifying cryptographic HMAC-SHA256 QR signature...
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {result && !loading && (
        <div
          className={`rounded-2xl border-2 p-6 shadow-sm space-y-5 ${
            result.status_badge === 'VALID'
              ? 'bg-emerald-50/50 border-emerald-400'
              : 'bg-red-50/60 border-red-400'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              {result.status_badge === 'VALID' ? (
                <ShieldCheck className="w-10 h-10 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-red-600" />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-slate-900">Verification Result</span>
                  <StatusBadge status={result.status_badge} />
                </div>
                <p className="text-sm text-slate-700 mt-0.5">{result.message}</p>
              </div>
            </div>

            {result.mode === 'POLICE' && (
              <Link
                to="/police/inspection"
                className="px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Open in Officer Inspection Console
              </Link>
            )}
          </div>

          {result.valid_qr && (
            <div className="grid sm:grid-cols-3 gap-5 items-center">
              <div className="flex items-center gap-4 sm:col-span-2">
                <img
                  src={result.driver_photo_url}
                  alt={result.driver_name}
                  className="w-20 h-20 rounded-xl object-cover border border-slate-300 bg-white"
                />
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase text-slate-500">
                    {result.status_badge === 'VALID'
                      ? 'Authorised Driver'
                      : 'Driver Status: Not Cleared'}
                  </div>
                  <div className="text-xl font-bold text-slate-900 flex items-center gap-2">
                    <UserCheck
                      className={`w-5 h-5 ${
                        result.status_badge === 'VALID' ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    />
                    {result.driver_name}
                  </div>
                  <div className="text-xs text-slate-600">
                    Driver ID: <span className="font-mono font-semibold">{result.driver_reg_id}</span>
                  </div>
                  <div className="inline-block mt-1 px-3 py-1 rounded-md bg-amber-300 text-slate-950 font-plate font-extrabold text-sm border border-amber-500">
                    {result.vehicle_reg_number}
                  </div>
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                      <Award className="w-3.5 h-3.5" />
                      Trust Score: {result.trust_score ?? 100}/100 ({(result.trust_badge || 'GOLD_VERIFIED').replaceAll('_', ' ')})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSosOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white hover:bg-red-700"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Trigger SOS for this Auto
                    </button>
                  </div>
                </div>
              </div>

              {/* Night-Duty Status Card */}
              <div
                className={`p-4 rounded-xl border ${
                  result.night_duty_authorized
                    ? 'bg-indigo-950 text-white border-indigo-700'
                    : 'bg-white text-slate-800 border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold uppercase opacity-80">
                  <Moon className="w-4 h-4" />
                  Night-Duty Permit (10 PM - 5 AM)
                </div>
                <div className="mt-2">
                  <StatusBadge status={result.night_duty_status} />
                </div>
                <div className="mt-2 text-xs">
                  {result.night_duty_authorized
                    ? `Authorised (${result.operating_zone || 'Shivamogga Zone'})`
                    : 'Not authorised for night-duty prepaid service'}
                </div>
              </div>
            </div>
          )}

          {/* Zero PII Assurance Banner */}
          <div className="flex items-center gap-2 text-xs text-slate-600 bg-white/80 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Privacy Guardrail Active: Public QR response contains zero PII (driver phone, home
              address, licence number, and internal police remarks are strictly withheld).
            </span>
          </div>
        </div>
      )}

      <SOSButtonModal
        open={sosOpen}
        onClose={() => setSosOpen(false)}
        defaultVehicle={result?.vehicle_reg_number || ''}
      />
    </div>
  )
}
