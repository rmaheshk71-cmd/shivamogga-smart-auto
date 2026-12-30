import React from 'react'

const STYLES = {
  VALID: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  AVAILABLE: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  RESOLVED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  CONFIRMED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  BOARDED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  COMPLETED: 'bg-emerald-100 text-emerald-800 border-emerald-300',

  PENDING: 'bg-amber-100 text-amber-800 border-amber-300',
  BUSY_ON_TRIP: 'bg-amber-100 text-amber-800 border-amber-300',
  MODERATE: 'bg-amber-100 text-amber-800 border-amber-300',
  REFUNDED: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  WAITING: 'bg-amber-100 text-amber-800 border-amber-300',
  DISPATCHED: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  OFFICER_RESPONDING: 'bg-blue-100 text-blue-800 border-blue-300',
  PENDING_REVIEW: 'bg-amber-100 text-amber-800 border-amber-300',
  IN_PROGRESS: 'bg-blue-100 text-blue-800 border-blue-300',
  MAINTENANCE: 'bg-amber-100 text-amber-800 border-amber-300',
  MEDIUM: 'bg-amber-100 text-amber-800 border-amber-300',
  RENEWAL_REQUESTED: 'bg-amber-100 text-amber-800 border-amber-300',

  EXPIRED: 'bg-red-100 text-red-800 border-red-300',
  SUSPENDED: 'bg-red-100 text-red-800 border-red-300',
  REJECTED: 'bg-red-100 text-red-800 border-red-300',
  CANCELLED: 'bg-slate-200 text-slate-700 border-slate-300',
  UNAUTHORISED: 'bg-red-100 text-red-800 border-red-300',
  HIGH: 'bg-red-100 text-red-800 border-red-300',
  HEAVY: 'bg-red-100 text-red-800 border-red-300',
  OPEN: 'bg-rose-100 text-rose-800 border-rose-300',
  ACTIVE_EMERGENCY: 'bg-red-600 text-white border-red-700 animate-pulse',
  'INVALID / TAMPERED QR': 'bg-red-600 text-white border-red-700',

  LOW: 'bg-slate-100 text-slate-700 border-slate-300',
  OFF_DUTY: 'bg-slate-200 text-slate-700 border-slate-300',
  INACTIVE: 'bg-slate-200 text-slate-700 border-slate-300',
  DISMISSED: 'bg-slate-200 text-slate-700 border-slate-300',
  CLOSED: 'bg-slate-200 text-slate-700 border-slate-300',
  NOT_ISSUED: 'bg-slate-100 text-slate-600 border-slate-300',
}

export default function StatusBadge({ status, className = '' }) {
  const key = (status || 'UNKNOWN').toUpperCase()
  const style = STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-300'
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style} ${className}`}
    >
      {key.replaceAll('_', ' ')}
    </span>
  )
}
