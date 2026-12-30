import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth.jsx'
import Layout from './components/Layout/Layout'
import PublicLayout from './components/Layout/PublicLayout'
import PublicHome from './pages/public/PublicHome'
import ReportDisaster from './pages/public/ReportDisaster'
import TrackReport from './pages/public/TrackReport'
import DisasterAwareness from './pages/public/DisasterAwareness'
import Login, { getHomePathForRole } from './pages/Login'
import Dashboard from './pages/Dashboard'
import Disasters from './pages/Disasters'
import MapPage from './pages/MapPage'
import Resources from './pages/Resources'
import Analytics from './pages/Analytics'
import AdminReports from './pages/AdminReports'
import AdminMonitoring from './pages/AdminMonitoring'
import CoordinatorOps from './pages/CoordinatorOps'
import FieldDashboard from './pages/FieldDashboard'

function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, user } = useAuth()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <Navigate to={getHomePathForRole(user?.role)} replace />
  }
  return children
}

function AppRoutes() {
  const { isAuthenticated, user } = useAuth()

  return (
    <Routes>
      {/* Public Portal (No login required) */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<PublicHome />} />
        <Route path="/report" element={<ReportDisaster />} />
        <Route path="/track" element={<TrackReport />} />
        <Route path="/awareness" element={<DisasterAwareness />} />
      </Route>

      {/* Staff Login */}
      <Route
        path="/login"
        element={
          isAuthenticated
            ? <Navigate to={getHomePathForRole(user?.role)} replace />
            : <Login />
        }
      />

      {/* Authenticated Staff Dashboards */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/disasters" element={<Disasters />} />
        <Route path="/map" element={<MapPage />} />
        <Route path="/resources" element={<Resources />} />
        <Route path="/analytics" element={<Analytics />} />

        <Route
          path="/admin/reports"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'COORDINATOR']}>
              <AdminReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/monitoring"
          element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminMonitoring />
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator"
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'COORDINATOR']}>
              <CoordinatorOps />
            </ProtectedRoute>
          }
        />
        <Route
          path="/field"
          element={
            <ProtectedRoute allowedRoles={['FIELD', 'ADMIN']}>
              <FieldDashboard />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
