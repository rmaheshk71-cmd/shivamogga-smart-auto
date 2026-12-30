import React, { useEffect, useState } from 'react'
import { MessageSquareWarning, Search, Sparkles, Upload } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import StatusBadge from '../../components/StatusBadge'

export default function GrievancePortalPage() {
  const { user } = useAuth()
  const [tab, setTab] = useState('submit')
  const [form, setForm] = useState({
    citizen_name: user?.name || '',
    citizen_phone: user?.phone || '',
    vehicle_reg_number: 'KA-14-B-7732',
    trip_receipt_code: '',
    description: '',
    incident_hour: '',
    evidence_url: '',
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
  const [submitted, setSubmitted] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const [ticketQuery, setTicketQuery] = useState('SMG-CMP-2026-001')
  const [tracked, setTracked] = useState(null)
  const [trackError, setTrackError] = useState('')

  const handleEvidenceUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api.post('/drivers/upload-file', fd)
      setForm((f) => ({ ...f, evidence_url: res.data.file_url }))
    } catch {
      setError('Failed to upload evidence photo')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const payload = {
        ...form,
        incident_hour: form.incident_hour !== '' ? Number(form.incident_hour) : null,
        evidence_url: form.evidence_url || null,
        trip_receipt_code: form.trip_receipt_code || null,
      }
      const res = await api.post('/complaints/', payload)
      setSubmitted(res.data)
      setTicketQuery(res.data.ticket_number)
    } catch (err) {
      setError(getApiError(err, 'Failed to submit complaint'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleTrack = async (e) => {
    e.preventDefault()
    setTrackError('')
    setTracked(null)
    try {
      const res = await api.get(`/complaints/track/${encodeURIComponent(ticketQuery.trim())}`)
      setTracked(res.data)
    } catch (err) {
      setTrackError(getApiError(err, 'Ticket not found'))
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Public Grievance &amp; Complaint Portal
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Report overcharging, ride refusal, misconduct, or unsafe driving. AI automatically
          categorizes complaints and escalates night-time or repeat-offender incidents.
        </p>
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('submit')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${
            tab === 'submit' ? 'bg-navy-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          Submit Complaint
        </button>
        <button
          type="button"
          onClick={() => setTab('track')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${
            tab === 'track' ? 'bg-navy-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
          }`}
        >
          Track by Ticket ID
        </button>
      </div>

      {tab === 'submit' ? (
        <div className="space-y-5">
          {submitted && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="font-bold text-emerald-900">
                  Complaint Registered: <span className="font-mono">{submitted.ticket_number}</span>
                </div>
                <StatusBadge status={submitted.priority} />
              </div>
              <div className="text-sm text-emerald-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  AI Classification: <strong>{submitted.auto_category}</strong> (Confidence:{' '}
                  {Math.round(submitted.confidence * 100)}%) — {submitted.reasoning}
                </span>
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4"
          >
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  value={form.citizen_name}
                  onChange={(e) => setForm({ ...form, citizen_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number (SMS Updates)
                </label>
                <input
                  type="text"
                  required
                  value={form.citizen_phone}
                  onChange={(e) => setForm({ ...form, citizen_phone: e.target.value })}
                  placeholder="+91-98XXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Auto Reg. Number
                </label>
                <input
                  type="text"
                  value={form.vehicle_reg_number}
                  onChange={(e) => setForm({ ...form, vehicle_reg_number: e.target.value })}
                  placeholder="KA-14-B-7732"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-plate"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Prepaid Receipt Code (Optional)
                </label>
                <input
                  type="text"
                  value={form.trip_receipt_code}
                  onChange={(e) => setForm({ ...form, trip_receipt_code: e.target.value })}
                  placeholder="SMG-RCP-..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Incident Hour (0–23)
                </label>
                <input
                  type="number"
                  min="0"
                  max="23"
                  value={form.incident_hour}
                  onChange={(e) => setForm({ ...form, incident_hour: e.target.value })}
                  placeholder="e.g. 23 for 11 PM"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Incident Description
              </label>
              <textarea
                rows={4}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe what happened (e.g., driver demanded Rs 200 instead of prepaid Rs 90 at 11 PM near Railway Station)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4" />
                {uploading ? 'Uploading...' : form.evidence_url ? 'Photo Uploaded' : 'Upload Photo Evidence'}
                <input type="file" accept="image/*" onChange={handleEvidenceUpload} className="hidden" />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm transition disabled:opacity-50"
              >
                <MessageSquareWarning className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Submit Grievance'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          <form onSubmit={handleTrack} className="flex gap-2">
            <input
              type="text"
              value={ticketQuery}
              onChange={(e) => setTicketQuery(e.target.value)}
              placeholder="Enter Complaint Ticket (e.g. SMG-CMP-2026-001)"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white text-sm font-semibold"
            >
              <Search className="w-4 h-4" />
              Track Status
            </button>
          </form>

          {trackError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {trackError}
            </div>
          )}

          {tracked && (
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono font-bold text-slate-900">{tracked.ticket_number}</div>
                <div className="flex gap-2">
                  <StatusBadge status={tracked.priority} />
                  <StatusBadge status={tracked.status} />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-slate-500">AI Category:</span>{' '}
                  <strong>{tracked.auto_category}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Vehicle:</span>{' '}
                  <strong className="font-plate">{tracked.vehicle_reg_number || 'N/A'}</strong>
                </div>
              </div>
              {tracked.resolution_notes && (
                <div className="p-3 bg-white border border-slate-200 rounded-lg text-sm">
                  <div className="text-xs font-semibold text-slate-500">Police Resolution Notes</div>
                  <div className="mt-1 text-slate-800">{tracked.resolution_notes}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
