import React, { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function PermitApprovalPage() {
  const [permits, setPermits] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadPermits = () => {
    api
      .get('/permits/')
      .then((r) => setPermits(r.data))
      .catch((err) => setError(getApiError(err, 'Failed to load permits')))
  }

  useEffect(() => {
    loadPermits()
  }, [])

  const takeAction = async (id, status, extendDays = 0) => {
    try {
      const payload = { status, remarks: `Officer action: ${status}` }
      if (extendDays > 0) {
        payload.valid_until = new Date(Date.now() + extendDays * 86400000).toISOString()
      }
      await api.patch(`/permits/${id}/action`, payload)
      setMsg(`Night-Duty Permit #${id} updated to ${status}.`)
      loadPermits()
    } catch (err) {
      setError(getApiError(err, 'Permit update failed'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Night-Duty Permit Approval &amp; Renewal Queue
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Approve, renew (+90 days), suspend, or cancel Night-Duty Permits. Approved permits are
          cryptographically signed with HMAC-SHA256.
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

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
          All Night-Duty Permits
        </div>
        <div className="overflow-x-auto">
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
                          onClick={() => takeAction(p.id, 'ACTIVE')}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => takeAction(p.id, 'REJECTED')}
                          className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {p.effective_status === 'EXPIRED' && (
                      <button
                        type="button"
                        onClick={() => takeAction(p.id, 'ACTIVE', 90)}
                        className="px-2.5 py-1 rounded bg-indigo-600 text-white text-xs font-semibold"
                      >
                        Renew (+90d)
                      </button>
                    )}
                    {p.effective_status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => takeAction(p.id, 'SUSPENDED')}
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
      </div>
    </div>
  )
}
