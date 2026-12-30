import React, { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { QRCodeCanvas } from 'qrcode.react'
import {
  Camera,
  CameraOff,
  Download,
  Image as ImageIcon,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import api from '../api/client'

export default function QRScannerWidget({
  onTokenDetected,
  onVehicleLookup,
  allowVehicleLookup = false,
}) {
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [showDemoQrs, setShowDemoQrs] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [regInput, setRegInput] = useState('')
  const [demoTokens, setDemoTokens] = useState(null)
  const scannerRef = useRef(null)
  const regionId = useRef(`qr-reader-${Math.random().toString(36).slice(2, 8)}`).current
  const fileRegionId = useRef(`qr-file-${Math.random().toString(36).slice(2, 8)}`).current

  useEffect(() => {
    api
      .get('/verify/demo-tokens')
      .then((res) => setDemoTokens(res.data))
      .catch(() => {})
    return () => {
      stopCamera()
    }
  }, [])

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop()
        }
        await scannerRef.current.clear()
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null
    }
    setCameraActive(false)
  }

  const startCamera = async () => {
    setCameraError('')
    try {
      const html5QrCode = new Html5Qrcode(regionId)
      scannerRef.current = html5QrCode
      setCameraActive(true)
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          stopCamera()
          onTokenDetected(decodedText)
        },
        () => {}
      )
    } catch {
      setCameraActive(false)
      setCameraError(
        'Camera permission denied or no webcam detected. Use "Scan QR Image File", "Show Demo QR Pictures", or the 1-click simulator below.'
      )
    }
  }

  const handleImageFileScan = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCameraError('')
    try {
      const fileScanner = new Html5Qrcode(fileRegionId)
      const decodedText = await fileScanner.scanFile(file, false)
      await fileScanner.clear()
      onTokenDetected(decodedText)
    } catch {
      setCameraError('Could not decode a valid QR code from that image file.')
    } finally {
      e.target.value = ''
    }
  }

  const downloadCanvasPng = (canvasId, filename) => {
    const canvas = document.getElementById(canvasId)
    if (!canvas) return
    const url = canvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const handleManualSubmit = (e) => {
    e.preventDefault()
    if (!manualInput.trim()) return
    onTokenDetected(manualInput.trim())
  }

  const handleRegLookup = (e) => {
    e.preventDefault()
    if (!regInput.trim() || !onVehicleLookup) return
    onVehicleLookup(regInput.trim().toUpperCase())
  }

  const simulateTampered = () => {
    const base =
      demoTokens?.compliant?.token ||
      'eyJ2IjoxLCJ0IjoiVkVISUNMRSIsInFpZCI6IlFSLVZFSC1LUTE0QTQ4MjEifQ.invalid'
    onTokenDetected(base.slice(0, -4) + 'XXXX')
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="w-5 h-5 text-slate-800" />
          <h3 className="font-semibold text-slate-900">QR Scanner &amp; Verification Input</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
            <ImageIcon className="w-4 h-4 text-indigo-600" />
            Scan QR Image File
            <input type="file" accept="image/*" onChange={handleImageFileScan} className="hidden" />
          </label>
          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
            >
              <Camera className="w-4 h-4" />
              Start Camera Scan
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition"
            >
              <CameraOff className="w-4 h-4" />
              Stop Camera
            </button>
          )}
        </div>
      </div>

      <div
        id={regionId}
        className={`w-full max-w-sm mx-auto rounded-lg overflow-hidden bg-slate-900 ${
          cameraActive ? 'min-h-[240px]' : 'hidden'
        }`}
      />
      <div id={fileRegionId} className="hidden" />

      {cameraError && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
          {cameraError}
        </div>
      )}

      {/* 1-click Live Demo Simulator + Downloadable QR Pictures */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live Demo QR Simulator &amp; Scannable QR Pictures
          </div>
          <button
            type="button"
            onClick={() => setShowDemoQrs(!showDemoQrs)}
            className="text-xs font-bold text-indigo-700 hover:underline"
          >
            {showDemoQrs ? 'Hide QR Pictures' : 'Show / Download Demo QR Pictures'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!demoTokens?.accepted_always?.token}
            onClick={() => onTokenDetected(demoTokens.accepted_always.token)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            Accepted Demo QR (Always Valid)
          </button>
          <button
            type="button"
            disabled={!demoTokens?.compliant?.token}
            onClick={() => onTokenDetected(demoTokens.compliant.token)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            Simulate QR Scan: Compliant ({demoTokens?.compliant?.reg_number || 'KA-14-A-4821'})
          </button>
          <button
            type="button"
            disabled={!demoTokens?.expired_night?.token}
            onClick={() => onTokenDetected(demoTokens.expired_night.token)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            <ShieldAlert className="w-4 h-4" />
            Simulate QR Scan: Expired Night Permit (
            {demoTokens?.expired_night?.reg_number || 'KA-14-B-7732'})
          </button>
          <button
            type="button"
            onClick={simulateTampered}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition"
          >
            <ShieldAlert className="w-4 h-4" />
            Test Tampered QR
          </button>
        </div>

        {showDemoQrs && demoTokens && (
          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            {demoTokens.accepted_always?.token && (
              <div className="bg-white border-2 border-emerald-500 rounded-xl p-4 flex flex-col items-center text-center gap-2">
                <div className="text-xs font-bold text-emerald-800">
                  ACCEPTED QR (Always Valid • {demoTokens.accepted_always.reg_number})
                </div>
                <QRCodeCanvas
                  id="demo-qr-accepted"
                  value={`${window.location.origin}/verify/${demoTokens.accepted_always.token}`}
                  size={170}
                  includeMargin={true}
                />
                <button
                  type="button"
                  onClick={() =>
                    downloadCanvasPng('demo-qr-accepted', 'ACCEPTED_DEMO_KA14A9999_QR.png')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </button>
              </div>
            )}

            <div className="bg-white border-2 border-emerald-400 rounded-xl p-4 flex flex-col items-center text-center gap-2">
              <div className="text-xs font-bold text-emerald-800">
                VALID Auto ({demoTokens.compliant.reg_number})
              </div>
              <QRCodeCanvas
                id="demo-qr-compliant"
                value={`${window.location.origin}/verify/${demoTokens.compliant.token}`}
                size={170}
                includeMargin={true}
              />
              <button
                type="button"
                onClick={() =>
                  downloadCanvasPng('demo-qr-compliant', `${demoTokens.compliant.reg_number}_QR.png`)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </button>
            </div>

            <div className="bg-white border-2 border-amber-400 rounded-xl p-4 flex flex-col items-center text-center gap-2">
              <div className="text-xs font-bold text-amber-800">
                Expired Night Permit ({demoTokens.expired_night.reg_number})
              </div>
              <QRCodeCanvas
                id="demo-qr-expired"
                value={`${window.location.origin}/verify/${demoTokens.expired_night.token}`}
                size={170}
                includeMargin={true}
              />
              <button
                type="button"
                onClick={() =>
                  downloadCanvasPng(
                    'demo-qr-expired',
                    `${demoTokens.expired_night.reg_number}_QR.png`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Manual QR token or Vehicle Registration input */}
      <div className={`grid gap-3 ${allowVehicleLookup ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste signed QR token or /verify/<token> URL"
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-lg bg-slate-800 text-white text-sm font-medium hover:bg-slate-700"
          >
            Verify
          </button>
        </form>

        {allowVehicleLookup && (
          <form onSubmit={handleRegLookup} className="flex gap-2">
            <input
              type="text"
              value={regInput}
              onChange={(e) => setRegInput(e.target.value)}
              placeholder="Officer Manual Lookup: e.g. KA-14-B-7732"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg font-plate focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
            >
              <Search className="w-4 h-4" />
              Lookup
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
