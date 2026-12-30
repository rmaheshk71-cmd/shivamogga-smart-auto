import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { LanguageProvider } from './context/LanguageContext'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'

import PublicHome from './pages/public/PublicHome'
import PublicVerifyPage from './pages/public/PublicVerifyPage'
import FareCalculatorPage from './pages/public/FareCalculatorPage'
import GrievancePortalPage from './pages/public/GrievancePortalPage'
import PassengerQueuePage from './pages/public/PassengerQueuePage'
import PassengerHistoryPage from './pages/public/PassengerHistoryPage'
import LiveAvailabilityPage from './pages/public/LiveAvailabilityPage'
import RideTrackingPage from './pages/public/RideTrackingPage'

import DriverPortalPage from './pages/driver/DriverPortalPage'
import DriverPermitsPage from './pages/driver/DriverPermitsPage'
import DriverRoutesPage from './pages/driver/DriverRoutesPage'

import LoginPage from './pages/police/LoginPage'
import PoliceInspectionPage from './pages/police/PoliceInspectionPage'
import PoliceApprovalsPage from './pages/police/PoliceApprovalsPage'
import ViolationsIncidentsPage from './pages/police/ViolationsIncidentsPage'

import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AdminOperationsPage from './pages/admin/AdminOperationsPage'
import QRManagementPage from './pages/admin/QRManagementPage'
import AdminUsersAuditPage from './pages/admin/AdminUsersAuditPage'

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              {/* Public / Citizen Workspace */}
              <Route path="/" element={<PublicHome />} />
              <Route path="/verify" element={<PublicVerifyPage />} />
              <Route path="/verify/:token" element={<PublicVerifyPage />} />
              <Route path="/availability" element={<LiveAvailabilityPage />} />
              <Route path="/queue" element={<PassengerQueuePage />} />
              <Route path="/fare-calculator" element={<FareCalculatorPage />} />
              <Route path="/track/:token" element={<RideTrackingPage />} />
              <Route path="/grievances" element={<GrievancePortalPage />} />
              <Route
                path="/my-passes"
                element={
                  <ProtectedRoute roles={['PASSENGER', 'DRIVER', 'OFFICER', 'ADMIN']}>
                    <PassengerHistoryPage />
                  </ProtectedRoute>
                }
              />

            {/* Driver Workspace */}
            <Route path="/driver/register" element={<DriverPortalPage />} />
            <Route
              path="/driver/permits"
              element={
                <ProtectedRoute roles={['DRIVER']}>
                  <DriverPermitsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/driver/routes"
              element={
                <ProtectedRoute roles={['DRIVER', 'OFFICER', 'ADMIN']}>
                  <DriverRoutesPage />
                </ProtectedRoute>
              }
            />

            {/* Traffic Police Officer Workspace */}
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/police/inspection"
              element={
                <ProtectedRoute roles={['OFFICER', 'ADMIN']}>
                  <PoliceInspectionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/police/approvals"
              element={
                <ProtectedRoute roles={['OFFICER', 'ADMIN']}>
                  <PoliceApprovalsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/police/documents"
              element={
                <ProtectedRoute roles={['OFFICER', 'ADMIN']}>
                  <PoliceApprovalsPage initialTab="docs" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/police/permits"
              element={
                <ProtectedRoute roles={['OFFICER', 'ADMIN']}>
                  <PoliceApprovalsPage initialTab="permits" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/police/violations"
              element={
                <ProtectedRoute roles={['OFFICER', 'ADMIN']}>
                  <ViolationsIncidentsPage />
                </ProtectedRoute>
              }
            />

            {/* Commissioner / Senior Admin Workspace */}
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute roles={['ADMIN']}>
                  <AdminDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/operations"
              element={
                <ProtectedRoute roles={['ADMIN']}>
                  <AdminOperationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/fares"
              element={<Navigate to="/admin/operations" replace />}
            />
            <Route
              path="/admin/stands"
              element={<Navigate to="/admin/operations" replace />}
            />
            <Route
              path="/admin/qr-codes"
              element={
                <ProtectedRoute roles={['ADMIN']}>
                  <QRManagementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={<Navigate to="/admin/dashboard" replace />}
            />
            <Route
              path="/admin/system"
              element={
                <ProtectedRoute roles={['ADMIN']}>
                  <AdminUsersAuditPage />
                </ProtectedRoute>
              }
            />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  )
}
