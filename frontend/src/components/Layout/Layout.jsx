/**
 * Staff application layout — Deep Brown (#5B1A03) sidebar, White (#FFFFFF) top bar,
 * Cream (#FFF4D2) main canvas, Orange (#EE7022) active state, and live notifications.
 */
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.jsx'
import api from '../../services/api'
import { getWsBaseUrl } from '../../services/ws'
import {
  AlertTriangle, LayoutDashboard, MapPin, Package,
  BarChart3, ChevronLeft, ChevronRight,
  LogOut, Bell, Shield, Menu, X, Radio,
  FileWarning, Activity, Compass, Globe,
} from 'lucide-react'

const ROLE_NAV = {
  ADMIN: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/admin/reports', icon: FileWarning, label: 'Disaster Reports' },
    { to: '/admin/monitoring', icon: Activity, label: 'Live Monitoring' },
    { to: '/coordinator', icon: Compass, label: 'Rescue Missions' },
    { to: '/disasters', icon: AlertTriangle, label: 'Disasters' },
    { to: '/map', icon: MapPin, label: 'GIS Map' },
    { to: '/resources', icon: Package, label: 'Resource Inventory' },
    { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  ],
  COORDINATOR: [
    { to: '/coordinator', icon: Compass, label: 'Coordinator Ops' },
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/admin/reports', icon: FileWarning, label: 'Disaster Reports' },
    { to: '/disasters', icon: AlertTriangle, label: 'Disasters' },
    { to: '/map', icon: MapPin, label: 'GIS Map' },
    { to: '/resources', icon: Package, label: 'Resource Inventory' },
    { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  ],
  FIELD: [
    { to: '/field', icon: Compass, label: 'Field Missions' },
    { to: '/map', icon: MapPin, label: 'GIS Map' },
    { to: '/disasters', icon: AlertTriangle, label: 'Disasters' },
    { to: '/resources', icon: Package, label: 'Resource Inventory' },
  ],
  VIEWER: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/disasters', icon: AlertTriangle, label: 'Disasters' },
    { to: '/map', icon: MapPin, label: 'GIS Map' },
    { to: '/resources', icon: Package, label: 'Resource Inventory' },
    { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  ],
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [clock, setClock] = useState(() => new Date())

  const navItems = ROLE_NAV[user?.role] || ROLE_NAV.VIEWER

  const loadNotifications = () => {
    api.get('/api/notifications')
      .then((res) => setNotifications(res.data || []))
      .catch(() => {})
  }

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    loadNotifications()
    const token = localStorage.getItem('access_token')
    if (!token) return
    const ws = new WebSocket(`${getWsBaseUrl()}/api/ws/staff?token=${encodeURIComponent(token)}`)
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data)
        if (msg.event === 'notification' || msg.event === 'new_report' || msg.event === 'mission_updated') {
          loadNotifications()
        }
      } catch {
        // ignore
      }
    }
    return () => ws.close()
  }, [])

  const handleMarkAllRead = async () => {
    await api.patch('/api/notifications/read-all').catch(() => {})
    loadNotifications()
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const unreadCount = notifications.filter((n) => !n.read_status).length
  const initials = (user?.full_name || user?.username || 'OP')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sidebarContent = (isMobile = false) => (
    <>
      <div className="flex items-center justify-between gap-3 px-4 py-4 border-b border-[#FFC15C] bg-[#FFFFFF] min-h-[64px]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-[#EE7022] border border-[#FFC15C] flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-[#FFFFFF]" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#5B1A03] tracking-tight truncate">
                Aegis <span className="text-[#EE7022]">AI</span>
              </p>
              <p className="text-[11px] font-semibold text-[#EE7022] leading-tight truncate">Command Center</p>
            </div>
          )}
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-[#5B1A03] hover:bg-[#FFF4D2]"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto bg-[#FFFFFF]" aria-label="Staff navigation">
        {(!collapsed || isMobile) && (
          <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-[#EE7022]">
            Operations
          </p>
        )}
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => isMobile && setMobileOpen(false)}
            className={({ isActive }) =>
              `sidebar-nav-item ${isActive ? 'active' : ''} ${collapsed && !isMobile ? 'justify-center px-2' : ''}`
            }
            title={collapsed && !isMobile ? label : undefined}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
          </NavLink>
        ))}

        <div className="pt-3 mt-3 border-t border-[#FFC15C]">
          <NavLink
            to="/"
            className={`sidebar-nav-item ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
            title="Public Citizen Portal"
          >
            <Globe className="w-4 h-4 flex-shrink-0 text-[#EE7022]" />
            {(!collapsed || isMobile) && <span>Public Portal</span>}
          </NavLink>
        </div>
      </nav>

      <div className="border-t border-[#FFC15C] bg-[#FFFFFF] p-3 space-y-2">
        {user && (
          <div className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#FFF4D2] border border-[#FFC15C] ${collapsed && !isMobile ? 'justify-center' : ''}`}>
            <div className="w-8 h-8 rounded-lg bg-[#EE7022] flex items-center justify-center text-xs font-extrabold text-[#FFFFFF] flex-shrink-0">
              {initials}
            </div>
            {(!collapsed || isMobile) && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-[#5B1A03] truncate">{user.full_name || user.username}</p>
                <span className="inline-block mt-0.5 text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#FFC15C] text-[#5B1A03]">
                  {user.role}
                </span>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className={`sidebar-nav-item w-full ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
          title="Logout"
        >
          <LogOut className="w-4 h-4 flex-shrink-0 text-[#EE7022]" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>

      {!isMobile && (
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center justify-center py-2.5 border-t border-[#FFC15C] bg-[#FFFFFF] text-[#5B1A03] hover:bg-[#FFF4D2] hover:text-[#EE7022] transition-colors cursor-pointer"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      )}
    </>
  )

  return (
    <div className="flex h-screen bg-[#FFF4D2] text-[#5B1A03] overflow-hidden">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-[#FFFFFF] text-[#5B1A03] border-r border-[#FFC15C] transition-all duration-300 ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-[#FFF4D2]" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 flex flex-col bg-[#FFFFFF] text-[#5B1A03] border-r border-[#FFC15C] animate-fade-in">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-[64px] bg-[#FFFFFF] border-b border-[#FFC15C] flex items-center justify-between px-4 lg:px-6 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-xl border border-[#FFC15C] text-[#5B1A03] hover:bg-[#FFF4D2]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#FFF4D2] border border-[#FFC15C] flex items-center justify-center flex-shrink-0">
                <Shield className="w-4 h-4 text-[#EE7022]" />
              </div>
              <span className="text-sm font-extrabold text-[#5B1A03] truncate">
                Aegis AI — Emergency Command Center
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03]">
              <Radio className="w-3 h-3 text-[#EE7022]" />
              ONLINE
            </span>
          </div>

          <div className="flex items-center gap-3 relative">
            <span className="hidden lg:inline-block text-xs font-bold text-[#5B1A03] bg-[#FFF4D2] border border-[#FFC15C] px-3 py-1.5 rounded-xl">
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>

            <button
              type="button"
              onClick={() => setAlertsOpen((v) => !v)}
              className="p-2 rounded-xl text-[#5B1A03] bg-[#FFF4D2] hover:bg-[#FFC15C] border border-[#FFC15C] transition-colors relative cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EE7022] border border-[#FFFFFF] text-[#FFFFFF] text-[10px] font-extrabold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {alertsOpen && (
              <div className="absolute right-0 top-12 w-80 aegis-card border border-[#FFC15C] p-4 z-50 animate-modal-in">
                <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#FFC15C]">
                  <span className="text-xs font-extrabold text-[#5B1A03]">Staff Notifications</span>
                  {unreadCount > 0 && (
                    <button type="button" onClick={handleMarkAllRead} className="text-xs font-bold text-[#EE7022] hover:underline cursor-pointer">
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#5B1A03] py-4 text-center">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        className={`p-2.5 rounded-xl border text-xs ${
                          n.read_status
                            ? 'bg-[#FFFFFF] border-[#FFC15C]'
                            : 'bg-[#FFF4D2] border-[#EE7022]'
                        }`}
                      >
                        <p className="font-bold text-[#5B1A03]">{n.title}</p>
                        <p className="text-[#5B1A03] mt-0.5">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {user && (
              <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-[#5B1A03] bg-[#FFF4D2] border border-[#FFC15C] px-3 py-1.5 rounded-xl">
                <span className="w-2 h-2 rounded-full bg-[#EE7022]" />
                <span>{user.username}</span>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
