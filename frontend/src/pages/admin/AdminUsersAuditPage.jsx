import React, { useEffect, useState } from 'react'
import { History, Shield, UserPlus } from 'lucide-react'
import api, { getApiError } from '../../api/client'
import StatusBadge from '../../components/StatusBadge'

export default function AdminUsersAuditPage() {
  const [users, setUsers] = useState([])
  const [logs, setLogs] = useState([])
  const [newUser, setNewUser] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    role: 'OFFICER',
    badge_number: '',
  })
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const loadAll = async () => {
    try {
      const [uRes, lRes] = await Promise.all([
        api.get('/auth/users'),
        api.get('/analytics/audit-logs'),
      ])
      setUsers(uRes.data)
      setLogs(lRes.data)
    } catch (err) {
      setError(getApiError(err, 'Failed to load admin records'))
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleCreateUser = async (e) => {
    e.preventDefault()
    setMsg('')
    setError('')
    try {
      await api.post('/auth/users', newUser)
      setMsg(`User ${newUser.email} created with role ${newUser.role}.`)
      setNewUser({ name: '', phone: '', email: '', password: '', role: 'OFFICER', badge_number: '' })
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'User creation failed'))
    }
  }

  const toggleActive = async (u) => {
    try {
      await api.patch(`/auth/users/${u.id}`, {
        role: u.role,
        is_active: !u.is_active,
      })
      loadAll()
    } catch (err) {
      setError(getApiError(err, 'Update failed'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Users, Roles &amp; Immutable Audit Trail
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Provision Traffic Police Officers, manage active roles, and inspect the append-only
          enforcement audit trail.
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

      {/* Create Officer / Admin */}
      <form
        onSubmit={handleCreateUser}
        className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <UserPlus className="w-5 h-5 text-indigo-600" />
          Provision Traffic Police Officer / Commissioner Account
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Full Name"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="Phone (+91-...)"
            value={newUser.phone}
            onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            required
            placeholder="Official Email"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="OFFICER">OFFICER (Field Inspector)</option>
            <option value="ADMIN">ADMIN (Commissioner / Senior)</option>
          </select>
          <input
            type="text"
            placeholder="Badge No (e.g. SMG-TP-125)"
            value={newUser.badge_number}
            onChange={(e) => setNewUser({ ...newUser, badge_number: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-slate-900 text-amber-300 text-sm font-bold hover:bg-slate-800"
        >
          Create Account
        </button>
      </form>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Shield className="w-5 h-5 text-slate-800" />
          Registered Accounts
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Badge</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2 font-semibold">{u.name}</td>
                  <td className="px-3 py-2">{u.email}</td>
                  <td className="px-3 py-2 font-mono">{u.role}</td>
                  <td className="px-3 py-2 font-mono">{u.badge_number || '-'}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={u.is_active ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleActive(u)}
                      className="px-2.5 py-1 rounded border border-slate-300 text-xs hover:bg-slate-50"
                    >
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <History className="w-5 h-5 text-amber-600" />
          Immutable Append-Only Audit Trail ({logs.length} Entries)
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Actor Role</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Payload Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                    {new Date(l.timestamp).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 font-mono">{l.actor_role}</td>
                  <td className="px-3 py-2 font-semibold">{l.action}</td>
                  <td className="px-3 py-2 font-mono">
                    {l.target_type}:{l.target_id}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-600 max-w-sm truncate">
                    {l.details_json}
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
