import React, { useEffect, useState } from 'react'
import { AlertTriangle, Bot, Gavel, MessageSquareWarning, ShieldAlert } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function ViolationsIncidentsPage() {
  const [sosList, setSosList] = useState([])
  const [alerts, setAlerts] = useState([])
  const [complaints, setComplaints] = useState([])
  const [violations, setViolations] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [notesMap, setNotesMap] = useState({})

  const loadAll = async () => {
    try {
      const [sRes, aRes, cRes, vRes] = await Promise.all([
        api.get('/safety/sos'),
        api.get('/inspections/alerts'),
        api.get('/complaints/'),
        api.get('/inspections/violations'),
      ])
      setSosList(sRes.data)
      setAlerts(aRes.data)
      setComplaints(cRes.data)
      setViolations(vRes.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load violations and incidents'))
    }
  }

  const updateSos = async (sosId, status) => {
    try {
      await api.patch(`/safety/sos/${sosId}`, {
        status,
        notes: `Officer updated SOS status to ${status}`,
      })
      setMsg(`SOS Alert #${sosId} updated to ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Failed to update SOS'))
    }
  }

  useEffect(() => {
    loadAll()
    const timer = setInterval(loadAll, 10000)
    return () => clearInterval(timer)
  }, [])

  const runScan = async () => {
    const res = await api.post('/inspections/alerts/scan')
    setMsg(`Intelligence scan complete: ${res.data.new_alerts_created} new alert(s) generated.`)
    loadAll()
  }

  const reviewAlert = async (alertId, status, actionTaken = null, fineAmount = 0) => {
    try {
      await api.patch(`/inspections/alerts/${alertId}/review`, {
        status,
        review_notes: notesMap[`alert-${alertId}`] || `Officer reviewed: ${status}`,
        action_taken: actionTaken,
        fine_amount: fineAmount,
      })
      setMsg(`Alert #${alertId} marked ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Review failed'))
    }
  }

  const updateComplaint = async (id, status) => {
    try {
      await api.patch(`/complaints/${id}`, {
        status,
        resolution_notes: notesMap[`comp-${id}`] || `Updated to ${status} by Officer`,
      })
      setMsg(`Complaint #${id} updated to ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Failed to update complaint'))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Violations, Public Grievances &amp; Human-in-the-Loop AI Alerts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Automated repeat-offender and expiry alerts require Traffic Police Officer verification
            before formal enforcement action.
          </p>
        </div>
        <button
          type="button"
          onClick={runScan}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold hover:bg-slate-800"
        >
          <Bot className="w-4 h-4 text-amber-400" />
          Run Automated Compliance Scan
        </button>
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

      {/* Passenger SOS Emergency Queue */}
      <div className="bg-white border-2 border-red-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-red-900">
          <ShieldAlert className="w-5 h-5 text-red-600" />
          Passenger SOS Emergency Guardian Alerts ({sosList.filter((s) => s.status !== 'RESOLVED').length} Active)
        </div>
        {sosList.length === 0 ? (
          <p className="text-xs text-slate-500">No SOS alerts triggered.</p>
        ) : (
          <div className="space-y-2.5">
            {sosList.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-xl border border-red-200 bg-red-50/60 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-red-950">{s.alert_code}</span>
                    <StatusBadge status={s.status} />
                    {s.vehicle_reg_number && (
                      <span className="px-2 py-0.5 rounded bg-amber-300 text-slate-950 font-plate font-bold">
                        {s.vehicle_reg_number}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-700">
                    Citizen: <strong>{s.citizen_name}</strong> ({s.citizen_phone}) • GPS:{' '}
                    {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                  </div>
                </div>
                {s.status !== 'RESOLVED' && (
                  <div className="flex gap-2">
                    {s.status === 'ACTIVE_EMERGENCY' && (
                      <button
                        type="button"
                        onClick={() => updateSos(s.id, 'OFFICER_RESPONDING')}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                      >
                        Dispatch &amp; Respond
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateSos(s.id, 'RESOLVED')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Human-in-the-Loop Alerts */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <AlertTriangle className="w-5 h-5 text-amber-600" />
          Human-in-the-Loop Intelligence Alerts ({alerts.filter((a) => a.status === 'PENDING_REVIEW').length} Pending Review)
        </div>
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900">{a.title}</span>
                  <StatusBadge status={a.severity} />
                  <StatusBadge status={a.status} />
                </div>
                <p className="text-xs text-slate-600">{a.description}</p>
              </div>
              {a.status === 'PENDING_REVIEW' && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Officer verification note..."
                    value={notesMap[`alert-${a.id}`] || ''}
                    onChange={(e) =>
                      setNotesMap({ ...notesMap, [`alert-${a.id}`]: e.target.value })
                    }
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => reviewAlert(a.id, 'CONFIRMED', 'NOTICE', 500)}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                  >
                    Confirm &amp; Issue Notice (₹500)
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewAlert(a.id, 'DISMISSED')}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-xs font-semibold hover:bg-slate-600"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Citizen Grievance Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <MessageSquareWarning className="w-5 h-5 text-red-600" />
          Public Grievance Queue (AI Categorized)
        </div>
        <div className="space-y-3">
          {complaints.map((c) => (
            <div
              key={c.id}
              className="p-4 rounded-xl border border-slate-200 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm">{c.ticket_number}</span>
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 text-xs font-semibold border border-indigo-200">
                    {c.auto_category}
                  </span>
                  <StatusBadge status={c.priority} />
                  <StatusBadge status={c.status} />
                </div>
                <span className="font-plate font-bold text-xs bg-amber-100 px-2 py-0.5 rounded">
                  {c.vehicle_reg_number || 'Unregistered'}
                </span>
              </div>
              <p className="text-sm text-slate-700">{c.description}</p>
              <div className="text-xs text-slate-500">
                Citizen: {c.citizen_name} ({c.citizen_phone})
              </div>
              {c.status !== 'RESOLVED' && c.status !== 'CLOSED' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Resolution notes..."
                    value={notesMap[`comp-${c.id}`] || ''}
                    onChange={(e) =>
                      setNotesMap({ ...notesMap, [`comp-${c.id}`]: e.target.value })
                    }
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => updateComplaint(c.id, 'IN_PROGRESS')}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                  >
                    Mark In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => updateComplaint(c.id, 'RESOLVED')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Resolve Grievance
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Violations Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Gavel className="w-5 h-5 text-slate-800" />
          Recorded Traffic Violations
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Vehicle</th>
                <th className="px-3 py-2">Driver</th>
                <th className="px-3 py-2">Violation Type</th>
                <th className="px-3 py-2">Severity</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Fine (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {violations.map((v) => (
                <tr key={v.id}>
                  <td className="px-3 py-2 font-plate font-bold">{v.vehicle_reg_number}</td>
                  <td className="px-3 py-2">{v.driver_name}</td>
                  <td className="px-3 py-2">{v.violation_type}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={v.severity} />
                  </td>
                  <td className="px-3 py-2 font-semibold">{v.action_taken}</td>
                  <td className="px-3 py-2">₹{v.fine_amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
