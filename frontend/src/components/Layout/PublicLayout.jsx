import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { AlertTriangle, Shield, Menu, X, Radio, LogIn } from 'lucide-react'

const PUBLIC_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/report', label: 'Report Disaster' },
  { to: '/track', label: 'Track Report' },
  { to: '/awareness', label: 'Disaster Awareness' },
]

export default function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-[#FFF4D2] text-[#5B1A03] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF] border-b border-[#FFC15C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <NavLink to="/" className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EE7022] border border-[#FFC15C] flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#FFFFFF]" />
            </div>
            <div>
              <p className="text-base font-extrabold text-[#5B1A03] tracking-tight leading-tight">
                Aegis <span className="text-[#EE7022]">AI</span>
              </p>
              <p className="text-[11px] font-semibold text-[#5B1A03] leading-tight hidden sm:block">
                Emergency Response Platform
              </p>
            </div>
          </NavLink>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1.5" aria-label="Public navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `public-nav-link ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03]">
              <Radio className="w-3.5 h-3.5 text-[#EE7022]" />
              24/7 READY
            </span>
            <NavLink
              to="/login"
              className="btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <LogIn className="w-3.5 h-3.5 text-[#5B1A03]" />
              Staff Login
            </NavLink>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-2 rounded-xl border border-[#FFC15C] text-[#5B1A03] hover:bg-[#FFF4D2] cursor-pointer"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="md:hidden border-t border-[#FFC15C] bg-[#FFFFFF] px-4 py-3 space-y-1.5">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `block public-nav-link ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="bg-[#FFFFFF] text-[#5B1A03] mt-14 border-t border-[#FFC15C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#FFF4D2] border border-[#FFC15C] flex items-center justify-center">
                <Shield className="w-3.5 h-3.5 text-[#EE7022]" />
              </div>
              <span className="text-sm font-extrabold text-[#5B1A03]">Aegis AI Command</span>
            </div>
            <p className="text-[#5B1A03] leading-relaxed">
              Public disaster reporting, AI triage, resource coordination, and real-time rescue tracking.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-bold text-[#EE7022] uppercase tracking-wider">Quick Links</p>
            <div className="flex flex-wrap gap-4 text-[#5B1A03] font-semibold">
              <NavLink to="/" className="hover:text-[#EE7022] transition-colors">Home</NavLink>
              <NavLink to="/report" className="hover:text-[#EE7022] transition-colors">Report Disaster</NavLink>
              <NavLink to="/track" className="hover:text-[#EE7022] transition-colors">Track Report</NavLink>
              <NavLink to="/awareness" className="hover:text-[#EE7022] transition-colors">Awareness</NavLink>
              <NavLink to="/login" className="hover:text-[#EE7022] transition-colors">Staff Login</NavLink>
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="font-bold text-[#EE7022] uppercase tracking-wider">Emergency Helplines (India)</p>
            <p className="text-[#5B1A03] font-medium">Unified Emergency: 112 · Disaster Helpline: 1078 · Ambulance: 108 · Fire: 101</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
