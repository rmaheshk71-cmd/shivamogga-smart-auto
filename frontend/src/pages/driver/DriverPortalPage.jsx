import React, { useEffect, useState } from 'react'
import { Car, FileText, QrCode, Sparkles, Upload } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import StatusBadge from '../../components/StatusBadge'

export default function DriverPortalPage() {
  const { user, setSession } = useAuth()
  const [workspace, setWorkspace] = useState(null)
  const [loading, setLoading] = useState(false)
  const [ocrNote, setOcrNote] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [regForm, setRegForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    dl_number: '',
    dl_expiry: '2029-06-30',
    address: '',
    vehicle_reg_number: '',
    rc_number: '',
    insurance_expiry: '2027-08-15',
    fitness_expiry: '2027-11-20',
    permit_expiry: '2028-09-30',
  })

  const loadWorkspace = async () => {
    setLoading(true)
    try {
      const res = await api.get('/drivers/me')
      setWorkspace(res.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load driver profile'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user?.role === 'DRIVER') {
      loadWorkspace()
    }
  }, [user])

  const handleOcrUpload = async (docType, file) => {
    if (!file) return
    setOcrNote(`Running OCR extraction on ${docType}...`)
    try {
      const fd = new FormData()
      fd.append('doc_type', docType)
      fd.append('file', file)
      const res = await api.post('/drivers/ocr-extract', fd)
      const data = res.data
      setRegForm((prev) => ({
        ...prev,
        ...(docType === 'DL' && data.dl_number ? { dl_number: data.dl_number } : {}),
        ...(docType === 'DL' && data.expiry_date ? { dl_expiry: data.expiry_date } : {}),
        ...(docType === 'RC' && data.rc_number ? { rc_number: data.rc_number } : {}),
        ...(docType === 'RC' && data.rc_number && !prev.vehicle_reg_number
          ? { vehicle_reg_number: data.rc_number }
          : {}),
        ...(docType === 'RC' && data.expiry_date ? { permit_expiry: data.expiry_date } : {}),
      }))
      setOcrNote(
        `OCR (${data.ocr_engine_used}) extracted ${
          docType === 'DL' ? data.dl_number : data.rc_number
        } • Expiry: ${data.expiry_date}`
      )
    } catch (err) {
      setOcrNote(getApiError(err, 'OCR extraction failed'))
    }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    try {
      const res = await api.post('/drivers/register', regForm)
      setSession(res.data.access_token, {
        id: res.data.driver.user_id,
        name: res.data.driver.user_name,
        email: res.data.driver.user_email,
        phone: res.data.driver.user_phone,
        role: 'DRIVER',
      })
      setSuccess(
        `Registration ${res.data.driver.reg_id} submitted! Traffic Police Officer will verify your documents.`
      )
    } catch (err) {
      setError(getApiError(err, 'Registration failed'))
    }
  }

  const handleDocReupload = async (entityType, entityId, docType, file) => {
    if (!file) return
    try {
      const fd = new FormData()
      fd.append('entity_type', entityType)
      fd.append('entity_id', String(entityId))
      fd.append('doc_type', docType)
      fd.append('file', file)
      await api.post('/drivers/documents', fd)
      setSuccess(`${docType} uploaded and queued for officer verification.`)
      loadWorkspace()
    } catch (err) {
      setError(getApiError(err, 'Upload failed'))
    }
  }

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Driver &amp; KA-14 Auto-Rickshaw Registration
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload your Driving Licence (DL) or RC to auto-fill fields with OCR, then submit for
            Shivamogga Traffic Police approval.
          </p>
        </div>

        {/* OCR Auto-Fill Banner */}
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-indigo-900 text-sm">
            <Sparkles className="w-4 h-4" />
            OCR Document Auto-Fill (DL &amp; RC Parser)
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-indigo-300 text-xs font-semibold text-indigo-900 cursor-pointer hover:bg-indigo-100">
              <Upload className="w-4 h-4" />
              Upload DL for OCR Auto-Fill
              <input
                type="file"
                onChange={(e) => handleOcrUpload('DL', e.target.files?.[0])}
                className="hidden"
              />
            </label>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-indigo-300 text-xs font-semibold text-indigo-900 cursor-pointer hover:bg-indigo-100">
              <Upload className="w-4 h-4" />
              Upload RC for OCR Auto-Fill
              <input
                type="file"
                onChange={(e) => handleOcrUpload('RC', e.target.files?.[0])}
                className="hidden"
              />
            </label>
          </div>
          {ocrNote && <div className="text-xs font-medium text-indigo-800">{ocrNote}</div>}
        </div>

        <form
          onSubmit={handleRegister}
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5"
        >
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={regForm.name}
                onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Phone</label>
              <input
                type="text"
                required
                value={regForm.phone}
                onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                placeholder="+91-98XXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={regForm.password}
                onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Driving Licence Number
              </label>
              <input
                type="text"
                required
                value={regForm.dl_number}
                onChange={(e) => setRegForm({ ...regForm, dl_number: e.target.value })}
                placeholder="KA14-2021-0048219"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">DL Expiry Date</label>
              <input
                type="date"
                required
                value={regForm.dl_expiry}
                onChange={(e) => setRegForm({ ...regForm, dl_expiry: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Home Address</label>
            <input
              type="text"
              value={regForm.address}
              onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
              placeholder="Gopala Extension, Shivamogga"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <hr className="border-slate-200" />
          <div className="font-semibold text-slate-900 flex items-center gap-2 text-sm">
            <Car className="w-4 h-4 text-amber-600" />
            Auto-Rickshaw Details (KA-14)
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle Reg. Number
              </label>
              <input
                type="text"
                required
                value={regForm.vehicle_reg_number}
                onChange={(e) => setRegForm({ ...regForm, vehicle_reg_number: e.target.value })}
                placeholder="KA-14-D-4410"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-plate"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">RC Number</label>
              <input
                type="text"
                required
                value={regForm.rc_number}
                onChange={(e) => setRegForm({ ...regForm, rc_number: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Insurance Expiry
              </label>
              <input
                type="date"
                value={regForm.insurance_expiry}
                onChange={(e) => setRegForm({ ...regForm, insurance_expiry: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Fitness Expiry
              </label>
              <input
                type="date"
                value={regForm.fitness_expiry}
                onChange={(e) => setRegForm({ ...regForm, fitness_expiry: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-navy-900 hover:bg-slate-800 text-white font-bold text-sm"
          >
            Submit Driver &amp; Vehicle Registration
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Driver Profile &amp; Digital QR ID</h1>
        <p className="text-sm text-slate-600 mt-1">
          View your approval status, QR code badge, uploaded documents, and inspection records.
        </p>
      </div>

      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {success}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading || !workspace ? (
        <div className="p-8 text-center text-slate-500">Loading driver workspace...</div>
      ) : (
        <>
          {/* Digital ID & Vehicle QR */}
          <div className="grid md:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <img
                src={workspace.driver.photo_url}
                alt={workspace.driver.user_name}
                className="w-20 h-20 rounded-xl border border-slate-200"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-lg text-slate-900">
                    {workspace.driver.user_name}
                  </span>
                  <StatusBadge status={workspace.driver.approval_status} />
                </div>
                <div className="text-xs font-mono text-slate-600">{workspace.driver.reg_id}</div>
                <div className="text-xs text-slate-600">
                  DL: {workspace.driver.dl_number} (Exp: {workspace.driver.dl_expiry})
                </div>
              </div>
            </div>

            {workspace.vehicles.map((v) => (
              <div
                key={v.id}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="inline-block px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-plate font-bold text-sm">
                    {v.reg_number}
                  </div>
                  <div>
                    <StatusBadge status={v.approval_status} />
                  </div>
                  <div className="text-xs text-slate-600">RC: {v.rc_number}</div>
                  <div className="text-xs text-slate-500">
                    Ins: {v.insurance_expiry} • Fit: {v.fitness_expiry}
                  </div>
                </div>
                <div className="text-center">
                  <QRCodeSVG
                    value={`${window.location.origin}/verify/${v.signed_qr_token}`}
                    size={88}
                  />
                  <div className="text-[10px] text-slate-500 mt-1 flex items-center justify-center gap-1">
                    <QrCode className="w-3 h-3" /> Official Auto QR
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Documents Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-slate-700" />
                Submitted Documents
              </h2>
              {workspace.vehicles[0] && (
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Insurance Renewal
                  <input
                    type="file"
                    onChange={(e) =>
                      handleDocReupload('VEHICLE', workspace.vehicles[0].id, 'INSURANCE', e.target.files?.[0])
                    }
                    className="hidden"
                  />
                </label>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Entity</th>
                    <th className="px-3 py-2">Extracted OCR Summary</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workspace.documents.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2 font-semibold">{d.doc_type}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{d.entity_type}</td>
                      <td className="px-3 py-2 text-xs text-slate-600 max-w-xs truncate">
                        {d.extracted_text}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={d.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Violations & Inspections */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-slate-900">
              Personal Violation &amp; Inspection History ({workspace.violations.length} Violations)
            </h2>
            {workspace.violations.length === 0 ? (
              <p className="text-sm text-emerald-700">Clean record — no traffic violations recorded.</p>
            ) : (
              <div className="space-y-2">
                {workspace.violations.map((v) => (
                  <div
                    key={v.id}
                    className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center justify-between text-sm"
                  >
                    <div>
                      <div className="font-semibold text-red-900">{v.violation_type}</div>
                      <div className="text-xs text-red-700">
                        Action: {v.action_taken} • Fine: ₹{v.fine_amount}
                      </div>
                    </div>
                    <StatusBadge status={v.severity} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
