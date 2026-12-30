/** Full-screen GIS map page */
import { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react'
import DisasterMap from '../components/Map/DisasterMap'
import api from '../services/api'

export default function MapPage() {
  const [disasters, setDisasters] = useState([])
  const [selectedDisaster, setSelectedDisaster] = useState('')

  useEffect(() => {
    api.get('/api/disasters').then((r) => setDisasters(r.data)).catch(console.error)
  }, [])

  return (
    <div className="space-y-4 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            GIS Impact <span className="text-[#EE7022]">Assessment Map</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-0.5">
            Interactive spatial telemetry — click any zone polygon for demographic & impact metrics
          </p>
        </div>
        <div className="aegis-card px-3.5 py-2 flex items-center gap-2.5">
          <MapPin className="w-4 h-4 text-[#EE7022]" />
          <label className="text-xs font-bold text-[#5B1A03] whitespace-nowrap">Disaster Filter:</label>
          <select
            value={selectedDisaster}
            onChange={(e) => setSelectedDisaster(e.target.value)}
            className="aegis-select min-w-[200px]"
          >
            <option value="">All Disasters</option>
            {disasters.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="aegis-card p-2 overflow-hidden">
        <DisasterMap
          disasterId={selectedDisaster || undefined}
          height="calc(100vh - 230px)"
        />
      </div>

      {/* Legend */}
      <div className="aegis-card px-4 py-3 flex flex-wrap items-center gap-5 text-xs font-bold text-[#5B1A03]">
        <span>Zone Priority:</span>
        {[
          ['CRITICAL', '#EE7022', '#5B1A03'],
          ['HIGH', '#FFC15C', '#EE7022'],
          ['MEDIUM', '#FFF4D2', '#FFC15C'],
          ['LOW', '#FFFFFF', '#5B1A03'],
        ].map(([label, bg, border]) => (
          <div key={label} className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 rounded" style={{ background: bg, border: `1.5px solid ${border}` }} />
            <span>{label}</span>
          </div>
        ))}
        <span className="ml-auto">🔴 Epicenter · 🏭 Warehouse · 🏥 Hospital · ⛺ Shelter</span>
      </div>
    </div>
  )
}
