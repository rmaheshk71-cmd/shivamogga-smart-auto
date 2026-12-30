import React, { useState } from 'react'
import { CreditCard, Lock, ShieldCheck, Smartphone, X } from 'lucide-react'
import api, { getApiError } from '../api/client'

export default function RazorpayTestModal({
  open,
  order,
  title,
  description,
  noticeText,
  onSuccess,
  onClose,
}) {
  const [method, setMethod] = useState('UPI (success@razorpay)')
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')

  if (!open || !order) return null

  const handlePayTest = async () => {
    setProcessing(true)
    setError('')
    try {
      // If real Razorpay Checkout JS + live test key are active, use native checkout
      if (order.mode === 'RAZORPAY_LIVE_TEST' && window.Razorpay) {
        const rzp = new window.Razorpay({
          key: order.key_id,
          amount: order.amount_paise,
          currency: order.currency,
          name: 'Shivamogga Smart Auto (Govt. Prepaid)',
          description,
          order_id: order.order_id,
          handler: async (response) => {
            await onSuccess(response)
            setProcessing(false)
          },
          modal: {
            ondismiss: () => setProcessing(false),
          },
          theme: { color: '#0f172a' },
        })
        rzp.open()
        return
      }

      // Built-in Razorpay TEST Sandbox authorization (no cash option; server signs & verifies HMAC)
      const sim = await api.post('/fares/razorpay-test/simulate-checkout', {
        order_id: order.order_id,
        method,
      })
      await onSuccess(sim.data)
    } catch (err) {
      setError(getApiError(err, 'Razorpay TEST payment failed'))
    } finally {
      setProcessing(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
        {/* Razorpay-style Header */}
        <div className="bg-navy-900 text-white p-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase">
                RAZORPAY TEST MODE
              </span>
              <span className="text-xs text-slate-300 font-mono">{order.order_id}</span>
            </div>
            <div className="font-bold text-base mt-1">{title}</div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div>
              <div className="text-xs text-slate-500">{description}</div>
              <div className="text-xs font-semibold text-emerald-700 mt-0.5">
                Payable to: Traffic Police Prepaid Staff (₹0 to Driver)
              </div>
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              ₹{Number(order.amount_inr).toFixed(2)}
            </div>
          </div>

          {noticeText && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium">
              {noticeText}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase text-slate-500">
              Select Online Test Method
            </div>
            {[
              { id: 'UPI (success@razorpay)', label: 'UPI / QR (Test: success@razorpay)', icon: Smartphone },
              { id: 'Card (4111 •••• 1111)', label: 'Test Visa Card (4111 •••• 1111)', icon: CreditCard },
              { id: 'NetBanking (SBI Test)', label: 'NetBanking (Test Bank)', icon: ShieldCheck },
            ].map((m) => {
              const Icon = m.icon
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`w-full flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold transition ${
                    method === m.id
                      ? 'border-navy-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            disabled={processing}
            onClick={handlePayTest}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <Lock className="w-4 h-4" />
            {processing
              ? 'Verifying Staff Counter Payment...'
              : `Pay ₹${Number(order.amount_inr).toFixed(2)} to Staff Online`}
          </button>
        </div>
      </div>
    </div>
  )
}
