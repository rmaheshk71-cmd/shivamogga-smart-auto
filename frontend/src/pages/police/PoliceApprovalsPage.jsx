import React, { useEffect, useState } from 'react'
import { Check, FileCheck2, RefreshCw, ShieldCheck, UserCheck, X } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function PoliceApprovalsPage({ initialTab = 'drivers' }) {
  const [tab, setTab] = useState(initialTab)
  const [drivers, setDrivers] = useState([])
  const [docs, setDocs] = useState([])
  const [permits, setPermits] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadAll = async () => {
    try {
      const [dRes, docRes, pRes] = await Promise.all([
        api.get('/drivers/'),
        api.get('/drivers/documents/queue'),
        api.get('/permits/'),
      ])
      setDrivers(dRes.data)
      setDocs(docRes.data)
      setPermits(pRes.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load approvals queue'))
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleDriverAction = async (driverId, status) => {
    setError('')
    try {
      await api.patch(`/drivers/${driverId}/approval`, { status })
      setMsg(`Driver #${driverId} marked ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Action failed'))
    }
  }

  const handleDocAction = async (docId, status) => {
    setError('')
    try {
      await api.patch(`/drivers/documents/${docId}`, {
        status,
        remarks: `Officer action: ${status}`,
      })
      setMsg(`Document #${docId} marked ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Action failed'))
    }
  }

  const handlePermitAction = async (id, status, extendDays = 0) => {
    setError('')
    try {
      const payload = { status, remarks: `Officer action: ${status}` }
      if (extendDays > 0) {
        payload.valid_until = new Date(Date.now() + extendDays * 86400000).toISOString()
      }
      await api.patch(`/permits/${id}/action`, payload)
      setMsg(`Night-Duty Permit #${id} updated to ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Permit update failed'))
    }
  }

  const pendingDrivers = drivers.filter((d) => d.approval_status === 'PENDING').length
  const pendingDocs = docs.filter((d) => d.status === 'PENDING').length
  const pendingPermits = permits.filter((p) => p.effective_status === 'PENDING').length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Traffic Police Approvals Queue (Drivers, Docs &amp; Night Permits)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Unified verification console for driver registrations, OCR-extracted DL/RC documents, and
          HMAC-signed Night-Duty Permits.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('drivers')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold ${
            tab === 'drivers'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          Drivers ({pendingDrivers} Pending)
        </button>
        <button
          type="button"
          onClick={() => setTab('docs')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold ${
            tab === 'docs'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          OCR Documents ({pendingDocs} Pending)
        </button>
        <button
          type="button"
          onClick={() => setTab('permits')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold ${
            tab === 'permits'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Night Permits ({pendingPermits} Pending)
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

      {tab === 'drivers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Reg ID</th>
                <th className="px-3 py-2">Driver Name</th>
                <th className="px-3 py-2">DL Number &amp; Expiry</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {drivers.map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-2 font-mono font-semibold">{d.reg_id}</td>
                  <td className="px-3 py-2">
                    <div className="font-semibold">{d.user_name}</div>
                    <div className="text-xs text-slate-500">{d.user_phone}</div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <div className="font-mono">{d.dl_number}</div>
                    <div className="text-slate-500">Exp: {d.dl_expiry}</div>
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={d.approval_status} />
                  </td>
                  <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleDriverAction(d.id, 'APPROVED')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDriverAction(d.id, 'REJECTED')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'docs' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Entity</th>
                <th className="px-3 py-2">Owner</th>
                <th className="px-3 py-2">Doc Type</th>
                <th className="px-3 py-2">OCR Extracted Text</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Verify</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docs.map((doc) => (
                <tr key={doc.id}>
                  <td className="px-3 py-2 font-mono text-xs">{doc.entity_label}</td>
                  <td className="px-3 py-2 text-xs">{doc.owner_name}</td>
                  <td className="px-3 py-2 font-semibold">{doc.doc_type}</td>
                  <td className="px-3 py-2 text-xs text-slate-600 max-w-xs truncate">
                    {doc.extracted_text}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={doc.status} />
                  </td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleDocAction(doc.id, 'APPROVED')}
                      className="px-2 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDocAction(doc.id, 'RENEWAL_REQUESTED')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500 text-white text-xs font-semibold"
                    >
                      <RefreshCw className="w-3 h-3" /> Renew
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDocAction(doc.id, 'REJECTED')}
                      className="px-2 py-1 rounded bg-red-600 text-white text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'permits' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Permit No.</th>
                <th className="px-3 py-2">Vehicle / Driver</th>
                <th className="px-3 py-2">Zone</th>
                <th className="px-3 py-2">Validity</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {permits.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2 font-mono font-semibold">{p.permit_number}</td>
                  <td className="px-3 py-2">
                    <div className="font-plate font-bold">{p.vehicle_reg_number}</div>
                    <div className="text-xs text-slate-500">
                      {p.driver_name} ({p.driver_reg_id})
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-600">{p.operating_zone}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {new Date(p.valid_from).toLocaleDateString()} →{' '}
                    {new Date(p.valid_until).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={p.effective_status} />
                  </td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    {p.effective_status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePermitAction(p.id, 'ACTIVE')}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePermitAction(p.id, 'REJECTED')}
                          className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {p.effective_status === 'EXPIRED' && (
                      <button
                        type="button"
                        onClick={() => handlePermitAction(p.id, 'ACTIVE', 90)}
                        className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-semibold"
                      >
                        Renew (+90d)
                      </button>
                    )}
                    {p.effective_status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handlePermitAction(p.id, 'SUSPENDED')}
                        className="px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-semibold"
                      >
                        Suspend
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
