import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Award,
  Car,
  ClipboardCheck,
  Download,
  IndianRupee,
  MapPin,
  MessageSquareWarning,
  ShieldAlert,
  Ticket,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api from '../../api/client'
import ShivamoggaMap from '../../components/ShivamoggaMap'
import StatusBadge from '../../components/StatusBadge'

const PIE_COLORS = ['#059669', '#dc2626', '#d97706']

export default function AdminDashboardPage() {
  const [data, setData] = useState(null)

  useEffect(() => {
    const load = () => {
      api.get('/analytics/dashboard').then((r) => setData(r.data)).catch(() => {})
    }
    load()
    const timer = setInterval(load, 10000)
    return () => clearInterval(timer)
  }, [])

  if (!data) {
    return <div className="p-8 text-center text-slate-500">Loading Centralized Command Dashboard...</div>
  }

  const { kpis, charts, gis, pending_alerts } = data

  const kpiCards = [
    { label: 'Registered Drivers', value: kpis.total_drivers, sub: `${kpis.approved_drivers} Approved`, icon: Users, color: 'text-blue-600' },
    { label: 'Approved Autos', value: kpis.approved_vehicles, sub: `${kpis.available_autos_live ?? 0} Live Available Now`, icon: Car, color: 'text-emerald-600' },
    { label: 'Night Permits (Active)', value: kpis.active_night_permits, sub: `${kpis.expired_night_permits} Expired • ${kpis.pending_night_permits} Pending`, icon: Award, color: 'text-indigo-600' },
    { label: 'Operational Stands', value: kpis.operational_stands, sub: `${kpis.total_stands} Total Stands`, icon: MapPin, color: 'text-teal-600' },
    { label: 'Inspections Today', value: kpis.inspections_today, sub: `${kpis.total_inspections} Total Logged`, icon: ClipboardCheck, color: 'text-amber-600' },
    { label: 'Open Grievances', value: kpis.open_complaints, sub: `${kpis.resolved_complaints} Resolved`, icon: MessageSquareWarning, color: 'text-rose-600' },
    { label: 'Live Queue Waiting', value: kpis.queue_waiting_total ?? 0, sub: 'Across Prepaid Stands', icon: Ticket, color: 'text-cyan-600' },
    { label: 'Active SOS Alerts', value: kpis.active_sos_alerts ?? 0, sub: 'Live Passenger Guardian', icon: ShieldAlert, color: 'text-red-600' },
    { label: 'Staff-Collected Escrow', value: kpis.prepaid_bookings_count ?? 0, sub: `₹${kpis.prepaid_revenue_inr ?? 0} Paid to Staff • ★ ${kpis.avg_ride_rating ?? 5.0} (${kpis.feedback_count ?? 0} Reviews)`, icon: IndianRupee, color: 'text-emerald-700' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Commissioner Command Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Real-time Shivamogga KA-14 prepaid auto monitoring, GIS hotspots, and compliance
            exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['drivers', 'vehicles', 'stands', 'permits'].map((rtype) => (
            <button
              key={rtype}
              type="button"
              onClick={async () => {
                const res = await api.get(`/analytics/reports/${rtype}?format=csv`, {
                  responseType: 'blob',
                })
                const url = window.URL.createObjectURL(new Blob([res.data]))
                const a = document.createElement('a')
                a.href = url
                a.download = `shivamogga_${rtype}_report.csv`
                document.body.appendChild(a)
                a.click()
                a.remove()
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 capitalize"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              {rtype} CSV
            </button>
          ))}
          <Link
            to="/police/violations"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700"
          >
            <AlertTriangle className="w-4 h-4" />
            Review {kpis.pending_ai_alerts} AI Alert(s)
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon
          return (
            <div
              key={c.label}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-start justify-between"
            >
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {c.label}
                </div>
                <div className="text-3xl font-extrabold text-slate-900 mt-1">{c.value}</div>
                <div className="text-xs text-slate-500 mt-1">{c.sub}</div>
              </div>
              <div className={`p-2.5 rounded-xl bg-slate-50 ${c.color}`}>
                <Icon className="w-6 h-6" />
              </div>
            </div>
          )
        })}
      </div>

      {/* GIS Map */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">
            Shivamogga GIS Operations Map (Stands, Hotspots &amp; Recommended Zones)
          </h2>
          <span className="text-xs text-slate-500">
            Green: Stand • Red Circle: Violation Hotspot • Purple Ring: New Stand Demand
          </span>
        </div>
        <ShivamoggaMap
          stands={gis.stands}
          hotspots={gis.hotspots}
          suggestedZones={gis.suggested_zones}
          sosPins={gis.sos_pins || []}
          heightClass="h-96"
        />
      </div>

      {/* Analytics Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-900">Public Complaints by AI Category</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.complaints_by_category}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#0f172a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-900">Night-Duty Permit Status Breakdown</h3>
          <div className="h-64 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.permit_breakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={85}
                  label
                >
                  {charts.permit_breakdown.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Automated Intelligence Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900">
            Automated Intelligence Flags (Human-in-the-Loop Queue)
          </h3>
          <Link to="/police/violations" className="text-xs font-semibold text-indigo-700 hover:underline">
            Verify &amp; Enforce →
          </Link>
        </div>
        {pending_alerts.length === 0 ? (
          <p className="text-sm text-slate-500">No pending alerts.</p>
        ) : (
          <div className="space-y-2">
            {pending_alerts.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-900">{a.title}</div>
                  <div className="text-xs text-slate-600">{a.description}</div>
                </div>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
