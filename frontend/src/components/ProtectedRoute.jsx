import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">Verifying session...</div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="max-w-lg mx-auto mt-12 bg-white border border-red-200 rounded-xl p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-red-700">Access Denied</h2>
        <p className="text-sm text-slate-600 mt-2">
          Your role ({user.role}) does not have permission to access this workspace.
        </p>
      </div>
    )
  }

  return children
}
