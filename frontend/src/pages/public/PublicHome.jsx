import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle, MapPin, Navigation, ShieldCheck, Activity,
  ArrowRight, Radio, BookOpen, Lock, Clock, Package, Users, Layers,
} from 'lucide-react'

const FEATURES = [
  {
    title: 'Public Disaster Reporting',
    desc: 'Citizens submit emergencies with GPS location pinning, severity, and photo evidence without needing an account.',
    icon: AlertTriangle,
  },
  {
    title: 'AI Disaster Analysis',
    desc: 'Rule-based triage scores priority, assesses nearby population exposure, detects duplicates, and suggests resources.',
    icon: Activity,
  },
  {
    title: 'Smart Resource Allocation',
    desc: 'Transactional inventory matching connects relief stocks from the nearest depots while preventing over-allocation.',
    icon: Package,
  },
  {
    title: 'Rescue Team Dispatch',
    desc: 'Coordinators rank and dispatch specialized field units with clear operational instructions and mission tracking.',
    icon: Users,
  },
  {
    title: 'Live Rescue Tracking',
    desc: 'Token-protected tracking portal displays mission timelines and real-time field unit movement on Leaflet maps.',
    icon: Navigation,
  },
  {
    title: 'Emergency Coordination',
    desc: 'Unified role-based command dashboards keep Admin, Coordinators, and Field Teams aligned with audit logging.',
    icon: ShieldCheck,
  },
]

const WORKFLOW_STEPS = [
  { step: '01', title: 'Citizen Submits Report', desc: 'Pin exact location on the map and receive a secure Report ID & tracking link.' },
  { step: '02', title: 'AI Triage & Verification', desc: 'System analyzes population exposure, duplicates, and recommends supplies for Coordinator approval.' },
  { step: '03', title: 'Team & Supply Dispatch', desc: 'Coordinator allocates depot inventory and assigns the closest qualified rescue team.' },
  { step: '04', title: 'Live Rescue & Closure', desc: 'Field team shares live GPS progress until citizens are safe and resources are reconciled.' },
]

export default function PublicHome() {
  const navigate = useNavigate()
  const [reportId, setReportId] = useState('')

  const handleQuickTrack = (e) => {
    e.preventDefault()
    if (!reportId.trim()) return
    navigate(`/track?report_id=${encodeURIComponent(reportId.trim())}`)
  }

  return (
    <div className="space-y-14 pb-8">
      {/* Hero Section */}
      <section className="bg-[#FFF4D2] border-b border-[#FFC15C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6 animate-fade-up">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFFFFF] border border-[#FFC15C] text-xs font-bold text-[#5B1A03]">
              <Radio className="w-3.5 h-3.5 text-[#EE7022]" />
              Citizen Emergency Reporting · No Account Required
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#5B1A03] leading-[1.14]">
              Intelligent Disaster Response.{' '}
              <span className="text-[#EE7022]">Faster Emergency Action.</span>
            </h1>

            <p className="text-[#5B1A03] text-base sm:text-lg max-w-2xl leading-relaxed">
              Report emergencies, coordinate rescue operations, and track response teams through
              one intelligent disaster management platform.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link
                to="/report"
                className="btn-primary inline-flex items-center gap-2.5 px-6 py-3.5 text-sm"
              >
                <AlertTriangle className="w-4 h-4" />
                Report Disaster
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                to="/track"
                className="btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm"
              >
                <Navigation className="w-4 h-4 text-[#5B1A03]" />
                Track Report
              </Link>

              <Link
                to="/awareness"
                className="btn-outline inline-flex items-center gap-2 px-4 py-3.5 text-sm"
              >
                <BookOpen className="w-4 h-4 text-[#EE7022]" />
                Disaster Awareness
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-semibold text-[#5B1A03]">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#EE7022]" /> Instant ID tracking
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#EE7022]" /> Interactive GPS pin confirmation
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#EE7022]" /> Real-time status updates
              </span>
            </div>
          </div>

          {/* Quick Track & Visual Card */}
          <div className="lg:col-span-5">
            <div className="aegis-card p-6 sm:p-7 space-y-5 animate-modal-in">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[11px] font-bold uppercase tracking-wider">
                    Live Rescue Tracker
                  </span>
                  <h2 className="text-xl font-extrabold text-[#5B1A03] mt-2">Track Your Report</h2>
                </div>
                <div className="w-11 h-11 rounded-xl bg-[#EE7022] flex items-center justify-center flex-shrink-0">
                  <Navigation className="w-5 h-5 text-[#FFFFFF]" />
                </div>
              </div>

              <p className="text-xs text-[#5B1A03] leading-relaxed">
                Enter your Report ID or number to monitor verification, rescue team assignment, and real-time response progress.
              </p>

              <form onSubmit={handleQuickTrack} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5">
                    Report ID
                  </label>
                  <input
                    type="text"
                    value={reportId}
                    onChange={(e) => setReportId(e.target.value)}
                    placeholder="e.g. AEG-2026-000001 or 1"
                    className="aegis-input"
                    required
                  />
                </div>

                <button type="submit" className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2">
                  Open Live Tracker
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Section (6 Cards) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 animate-fade-up" style={{ animationDelay: '80ms' }}>
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#EE7022]">
            Platform Capabilities
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#5B1A03] mt-1">
            Built for Rapid Emergency Coordination
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map(({ title, desc, icon: Icon }) => (
            <div key={title} className="aegis-card aegis-card-hover p-6 space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFF4D2] border border-[#FFC15C] flex items-center justify-center">
                <Icon className="w-5 h-5 text-[#EE7022]" />
              </div>
              <h3 className="text-base font-bold text-[#5B1A03]">{title}</h3>
              <p className="text-sm text-[#5B1A03] leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How Aegis AI Works / Emergency Workflow */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 animate-fade-up" style={{ animationDelay: '140ms' }}>
        <div className="aegis-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFC15C] pb-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#EE7022]">
                How Aegis AI Works
              </span>
              <h2 className="text-2xl font-extrabold text-[#5B1A03] mt-0.5">
                Emergency Response Workflow
              </h2>
            </div>
            <Layers className="w-6 h-6 text-[#EE7022]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {WORKFLOW_STEPS.map((w) => (
              <div key={w.step} className="aegis-surface-cream p-5 space-y-2.5">
                <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#EE7022] text-[#FFFFFF] text-xs font-extrabold">
                  Step {w.step}
                </span>
                <h3 className="text-sm font-bold text-[#5B1A03]">{w.title}</h3>
                <p className="text-xs text-[#5B1A03] leading-relaxed">{w.desc}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[#5B1A03]">Need Preparedness Guidance?</p>
              <p className="text-xs text-[#5B1A03]">Review safety procedures for earthquakes, floods, fires, and landslides.</p>
            </div>
            <Link to="/awareness" className="btn-secondary px-5 py-2.5 text-xs inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4" /> Explore Disaster Awareness
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
