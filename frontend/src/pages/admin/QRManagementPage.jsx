import React, { useEffect, useState } from 'react'
import { Copy, Download, QrCode, RefreshCw } from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import api, { getApiError } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import StatusBadge from '../../components/StatusBadge'

export default function QRManagementPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [vehicles, setVehicles] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadVehicles = () => {
    api
      .get('/drivers/vehicles')
      .then((r) => setVehicles(r.data))
      .catch((err) => setError(getApiError(err, 'Failed to load QR registry')))
  }

  useEffect(() => {
    loadVehicles()
  }, [])

  const regenerateQr = async (vehicleId, regNumber) => {
    try {
      await api.post(`/drivers/vehicles/${vehicleId}/regenerate-qr`)
      setMsg(`QR token regenerated for ${regNumber}. Previous QR decals are now revoked.`)
      loadVehicles()
    } catch (err) {
      setError(getApiError(err, 'Failed to regenerate QR'))
    }
  }

  const copyVerifyLink = (token) => {
    const url = `${window.location.origin}/verify/${token}`
    navigator.clipboard?.writeText(url)
    setMsg(`Copied verification link: ${url}`)
  }

  const downloadQrPng = (vehicleId, regNumber) => {
    const canvas = document.getElementById(`admin-qr-${vehicleId}`)
    if (!canvas) return
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `${regNumber}_QR.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Cryptographic QR Code Registry &amp; Revocation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Each QR code encodes an opaque HMAC-SHA256 signed verification URL with zero PII.
          Administrators can revoke compromised stickers and issue fresh tokens instantly.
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

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {vehicles.map((v) => (
          <div
            key={v.id}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-block px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-plate font-bold text-sm">
                  {v.reg_number}
                </div>
                <div className="font-semibold text-sm text-slate-900">{v.driver_name}</div>
                <div className="text-xs font-mono text-slate-500">{v.driver_reg_id}</div>
                <StatusBadge status={v.approval_status} />
              </div>
              <div className="p-1.5 border border-slate-200 rounded-lg bg-white">
                <QRCodeCanvas
                  id={`admin-qr-${v.id}`}
                  value={`${window.location.origin}/verify/${v.signed_qr_token}`}
                  size={96}
                  includeMargin={true}
                />
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-500 truncate bg-slate-50 p-2 rounded border border-slate-100">
              <QrCode className="w-3 h-3 inline mr-1" />
              {v.qr_token_id}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadQrPng(v.id, v.reg_number)}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => copyVerifyLink(v.signed_qr_token)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Link
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => regenerateQr(v.id, v.reg_number)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Revoke &amp; Reissue
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
