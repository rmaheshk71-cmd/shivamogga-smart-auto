import React, { useEffect, useState } from 'react'
import { Check, FileCheck2, RefreshCw, X } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function DocVerificationPage() {
  const [drivers, setDrivers] = useState([])
  const [docs, setDocs] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadAll = async () => {
    try {
      const [dRes, docRes] = await Promise.all([
        api.get('/drivers/'),
        api.get('/drivers/documents/queue'),
      ])
      setDrivers(dRes.data)
      setDocs(docRes.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load verification queue'))
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleDriverAction = async (driverId, status) => {
    try {
      await api.patch(`/drivers/${driverId}/approval`, { status })
      setMsg(`Driver #${driverId} marked ${status}.`)
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Action failed'))
    }
  }

  const handleDocAction = async (docId, status) => {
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Driver Registration &amp; Document Verification Queue
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Review pending driver onboarding requests, verify OCR-extracted DL/RC/Insurance records,
          and approve or reject registrations.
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

      {/* Driver Registration Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Driver Registration Queue</h2>
        <div className="overflow-x-auto">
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
      </div>

      {/* Individual Documents Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <FileCheck2 className="w-5 h-5 text-indigo-600" />
          Uploaded Documents Queue
        </div>
        <div className="overflow-x-auto">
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
      </div>
    </div>
  )
}
