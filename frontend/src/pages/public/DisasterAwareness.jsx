import { Link } from 'react-router-dom'
import { ShieldAlert, PhoneCall, CheckCircle2, AlertTriangle } from 'lucide-react'

const GUIDES = [
  {
    title: 'Earthquake Safety',
    icon: '🌍',
    dos: ['Drop, Cover, and Hold On under sturdy furniture', 'Move away from glass windows and heavy shelves', 'Expect aftershocks and evacuate damaged structures calmly'],
  },
  {
    title: 'Flood & Flash Floods',
    icon: '🌊',
    dos: ['Move immediately to higher ground', 'Avoid walking or driving through moving floodwater', 'Turn off main power and gas if water enters your home'],
  },
  {
    title: 'Fire & Smoke Emergencies',
    icon: '🔥',
    dos: ['Stay low beneath smoke while evacuating', 'Use stairs instead of elevators', 'Check closed doors for heat before opening'],
  },
  {
    title: 'Cyclones & Landslides',
    icon: '🌀',
    dos: ['Follow official evacuation orders early', 'Stay clear of steep slopes and saturated hillsides', 'Keep emergency water, torch, and first-aid kit ready'],
  },
]

export default function DisasterAwareness() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-extrabold uppercase tracking-widest text-[#EE7022]">
            Preparedness & Safety
          </span>
          <h1 className="text-3xl font-extrabold text-[#5B1A03] mt-1">Disaster Awareness Guide</h1>
          <p className="text-[#5B1A03] text-sm mt-1">
            Essential life-saving procedures before, during, and immediately after an emergency.
          </p>
        </div>
        <Link to="/report" className="btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm">
          <AlertTriangle className="w-4 h-4" /> Report an Emergency
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {GUIDES.map((g) => (
          <div key={g.title} className="aegis-card aegis-card-hover p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-[#FFC15C] pb-3">
              <span className="text-2xl">{g.icon}</span>
              <h2 className="text-lg font-extrabold text-[#5B1A03]">{g.title}</h2>
            </div>
            <ul className="space-y-2.5">
              {g.dos.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#5B1A03]">
                  <CheckCircle2 className="w-4 h-4 text-[#EE7022] mt-0.5 flex-shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="aegis-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#EE7022] flex items-center justify-center flex-shrink-0">
            <PhoneCall className="w-5 h-5 text-[#FFFFFF]" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#5B1A03]">Emergency Contact Numbers (India)</h3>
            <p className="text-xs font-semibold text-[#5B1A03] mt-0.5">
              Unified Emergency: 112 · NDMA / Disaster Helpline: 1078 · Fire: 101 · Ambulance: 108
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FFF4D2] border border-[#FFC15C] text-xs font-bold text-[#5B1A03]">
          <ShieldAlert className="w-4 h-4 text-[#EE7022]" />
          Always prioritize personal safety before submitting a report.
        </div>
      </div>
    </div>
  )
}
