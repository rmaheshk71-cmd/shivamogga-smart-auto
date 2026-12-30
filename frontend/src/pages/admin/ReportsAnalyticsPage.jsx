import React, { useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import api, { getApiError } from '../../api/client'

const REPORT_TYPES = [
  { key: 'drivers', label: 'Driver-Wise Compliance' },
  { key: 'vehicles', label: 'Vehicle-Wise Compliance' },
  { key: 'stands', label: 'Stand-Wise Trips & Volume' },
  { key: 'permits', label: 'Night-Duty Permit Register' },
]

export default function ReportsAnalyticsPage() {
  const [reportType, setReportType] = useState('drivers')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api
      .get(`/analytics/reports/${reportType}`)
      .then((r) => setRows(r.data.rows || []))
      .catch((err) => setError(getApiError(err, 'Failed to load report')))
  }, [reportType])

  const downloadCsv = async () => {
    try {
      const res = await api.get(`/analytics/reports/${reportType}?format=csv`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `shivamogga_${reportType}_report.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (err) {
      setError(getApiError(err, 'CSV export failed'))
    }
  }

  const columns = rows.length > 0 ? Object.keys(rows[0]) : []

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Compliance Reports &amp; Export Center
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Generate driver-wise, vehicle-wise, stand-wise, and permit-wise compliance reports in
            CSV or printable format.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-bold hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-2">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.key}
            type="button"
            onClick={() => setReportType(rt.key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
              reportType === rt.key
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <div className="font-bold text-slate-900 mb-3">
          {REPORT_TYPES.find((r) => r.key === reportType)?.label} ({rows.length} Records)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="px-3 py-2">
                    {col.replaceAll('_', ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, idx) => (
                <tr key={idx}>
                  {columns.map((col) => (
                    <td key={col} className="px-3 py-2">
                      {String(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
