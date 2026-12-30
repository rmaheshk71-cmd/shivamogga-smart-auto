import React, { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, ShieldAlert, Upload } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import QRScannerWidget from '../../components/QRScannerWidget'
import StatusBadge from '../../components/StatusBadge'

export default function PoliceInspectionPage() {
  const [scanData, setScanData] = useState(null)
  const [inspections, setInspections] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [form, setForm] = useState({
    location_text: 'Shivamogga Town Railway Station Checkpost',
    lat: 13.9325,
    lng: 75.5768,
    permit_verified: true,
    docs_verified: true,
    remarks: '',
    evidence_photo_url: '',
    record_violation: false,
    violation_type: 'Expired Night-Duty Permit',
    severity: 'HIGH',
    action_taken: 'NOTICE',
    fine_amount: '500',
  })

  const loadInspections = () => {
    api.get('/inspections/').then((r) => setInspections(r.data)).catch(() => {})
  }

  useEffect(() => {
    loadInspections()
  }, [])

  const applyScanResult = (data) => {
    setScanData(data)
    if (data.valid_qr) {
      const hasExpiredDocs =
        data.dl_expired || data.insurance_expired || data.fitness_expired || data.permit_expired
      setForm((prev) => ({
        ...prev,
        permit_verified: data.night_duty_authorized,
        docs_verified: !hasExpiredDocs,
        record_violation: data.night_duty_status === 'EXPIRED' || hasExpiredDocs,
        violation_type:
          data.night_duty_status === 'EXPIRED'
            ? 'Expired Night-Duty Permit'
            : hasExpiredDocs
            ? 'Expired Mandatory Documents'
            : 'Overcharging / Meter Tampering',
      }))
    }
  }

  const handleTokenScan = async (rawToken) => {
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      let clean = rawToken.trim()
      if (clean.includes('/verify/')) {
        clean = clean.split('/verify/').pop().replace(/^\/+|\/+$/g, '')
      }
      const res = await api.get(`/verify/${encodeURIComponent(clean)}`)
      applyScanResult(res.data)
    } catch (err) {
      setError(getApiError(err, 'QR verification failed'))
    } finally {
      setLoading(false)
    }
  }

  const handleVehicleLookup = async (regNo) => {
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const res = await api.get(`/verify/lookup/vehicle/${encodeURIComponent(regNo)}`)
      applyScanResult(res.data)
    } catch (err) {
      setError(getApiError(err, 'Vehicle not found'))
    } finally {
      setLoading(false)
    }
  }

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api.post('/drivers/upload-file', fd)
      setForm((f) => ({ ...f, evidence_photo_url: res.data.file_url }))
    } catch {
      setError('Evidence upload failed')
    }
  }

  const handleSubmitInspection = async (e) => {
    e.preventDefault()
    if (!scanData?.driver_id || !scanData?.vehicle_id) return
    setError('')
    setSuccess('')
    try {
      const payload = {
        driver_id: scanData.driver_id,
        vehicle_id: scanData.vehicle_id,
        location_text: form.location_text,
        lat: Number(form.lat),
        lng: Number(form.lng),
        permit_verified: form.permit_verified,
        docs_verified: form.docs_verified,
        remarks: form.remarks,
        evidence_photo_url: form.evidence_photo_url || null,
        violation_type: form.record_violation ? form.violation_type : null,
        severity: form.severity,
        action_taken: form.record_violation ? form.action_taken : null,
        fine_amount: form.record_violation ? Number(form.fine_amount) || 0 : 0,
      }
      const res = await api.post('/inspections/', payload)
      setSuccess(
        `Inspection #${res.data.id} logged for ${res.data.vehicle_reg_number}${
          res.data.violation_id ? ` with Violation #${res.data.violation_id}` : ''
        }.`
      )
      loadInspections()
    } catch (err) {
      setError(getApiError(err, 'Failed to log inspection'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Traffic Police Field Inspection &amp; Authenticated QR Scanner
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Authenticated officers see full DL, Insurance, Fitness, Night-Duty Permit validity, and
          violation history. Log inspections and enforcement actions directly to the immutable audit
          trail.
        </p>
      </div>

      <QRScannerWidget
        onTokenDetected={handleTokenScan}
        onVehicleLookup={handleVehicleLookup}
        allowVehicleLookup={true}
      />

      {loading && (
        <div className="p-6 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
          Fetching full Traffic Police compliance record...
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {success}
        </div>
      )}

      {scanData && !loading && (
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          {/* Full Officer Compliance View */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                {scanData.valid_qr ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-600" />
                )}
                Officer Compliance Inspection View
              </div>
              <StatusBadge status={scanData.status_badge} />
            </div>

            {!scanData.valid_qr ? (
              <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {scanData.message}
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <img
                    src={scanData.driver_photo_url}
                    alt={scanData.driver_name}
                    className="w-16 h-16 rounded-xl border border-slate-200"
                  />
                  <div>
                    <div className="font-bold text-lg text-slate-900">{scanData.driver_name}</div>
                    <div className="text-xs text-slate-600">
                      {scanData.driver_reg_id} • Phone: <strong>{scanData.driver_phone}</strong>
                    </div>
                    <div className="inline-block mt-1 px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-plate font-bold text-xs">
                      {scanData.vehicle_reg_number}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className={`p-2.5 rounded-lg border ${scanData.dl_expired ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="text-slate-500">Driving Licence</div>
                    <div className="font-mono font-bold">{scanData.dl_number}</div>
                    <div>Exp: {scanData.dl_expiry}</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${scanData.insurance_expired ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="text-slate-500">Insurance</div>
                    <div className="font-bold">{scanData.insurance_expired ? 'EXPIRED' : 'Valid'}</div>
                    <div>Exp: {scanData.insurance_expiry}</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${scanData.fitness_expired ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="text-slate-500">Fitness (FC)</div>
                    <div className="font-bold">{scanData.fitness_expired ? 'EXPIRED' : 'Valid'}</div>
                    <div>Exp: {scanData.fitness_expiry}</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${scanData.night_duty_authorized ? 'bg-emerald-50 border-emerald-300' : 'bg-red-50 border-red-300'}`}>
                    <div className="text-slate-500">Night-Duty Permit</div>
                    <div className="font-bold">{scanData.night_duty_status}</div>
                    <div>{scanData.night_permit_number || 'None'}</div>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-900 text-white text-xs flex items-center justify-between">
                  <span>
                    Prior Violations: <strong>{scanData.past_violation_count}</strong> • Public
                    Complaints: <strong>{scanData.recent_complaint_count}</strong>
                  </span>
                  {scanData.pending_alerts_count > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500 text-white font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {scanData.pending_alerts_count} AI Alert(s)
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* 1-Click Log Inspection Form */}
          {scanData.valid_qr && (
            <form
              onSubmit={handleSubmitInspection}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <ClipboardCheck className="w-5 h-5 text-amber-600" />
                Log Field Inspection
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Checkpost / GPS Location
                </label>
                <input
                  type="text"
                  required
                  value={form.location_text}
                  onChange={(e) => setForm({ ...form, location_text: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.docs_verified}
                    onChange={(e) => setForm({ ...form, docs_verified: e.target.checked })}
                  />
                  Documents Verified
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.permit_verified}
                    onChange={(e) => setForm({ ...form, permit_verified: e.target.checked })}
                  />
                  Night Permit Verified
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Officer Remarks
                </label>
                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Field inspection observations..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-3">
                <label className="flex items-center gap-2 text-sm font-semibold text-red-700">
                  <input
                    type="checkbox"
                    checked={form.record_violation}
                    onChange={(e) => setForm({ ...form, record_violation: e.target.checked })}
                  />
                  Record Violation / Issue Enforcement Action
                </label>

                {form.record_violation && (
                  <div className="grid sm:grid-cols-2 gap-3 bg-red-50 border border-red-200 rounded-lg p-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Violation Type
                      </label>
                      <select
                        value={form.violation_type}
                        onChange={(e) => setForm({ ...form, violation_type: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option>Expired Night-Duty Permit</option>
                        <option>Expired Mandatory Documents</option>
                        <option>Overcharging / Refusal</option>
                        <option>No QR Displayed</option>
                        <option>Unsafe / Rash Driving</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Action Taken
                      </label>
                      <select
                        value={form.action_taken}
                        onChange={(e) => setForm({ ...form, action_taken: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="WARNING">WARNING</option>
                        <option value="NOTICE">NOTICE</option>
                        <option value="FINE">FINE</option>
                        <option value="SUSPENSION">SUSPENSION</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Severity
                      </label>
                      <select
                        value={form.severity}
                        onChange={(e) => setForm({ ...form, severity: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="LOW">LOW</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="HIGH">HIGH</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fine Amount (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={form.fine_amount}
                        onChange={(e) => setForm({ ...form, fine_amount: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4" />
                  {form.evidence_photo_url ? 'Photo Attached' : 'Photo Evidence'}
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-slate-800 text-white font-bold text-sm"
                >
                  Save Inspection Log
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Recent Inspections Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Recent Field Inspections</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Vehicle</th>
                <th className="px-3 py-2">Driver</th>
                <th className="px-3 py-2">Location</th>
                <th className="px-3 py-2">Docs / Permit</th>
                <th className="px-3 py-2">Officer</th>
                <th className="px-3 py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inspections.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2 font-plate font-bold">{i.vehicle_reg_number}</td>
                  <td className="px-3 py-2">{i.driver_name}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{i.location_text}</td>
                  <td className="px-3 py-2 text-xs">
                    Docs: <strong>{i.docs_verified ? 'OK' : 'FAIL'}</strong> • Permit:{' '}
                    <strong>{i.permit_verified ? 'OK' : 'FAIL'}</strong>
                  </td>
                  <td className="px-3 py-2 text-xs">{i.officer_name}</td>
                  <td className="px-3 py-2 text-xs text-slate-500">
                    {new Date(i.inspected_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
