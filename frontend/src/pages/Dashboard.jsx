/**
 * Main Command Dashboard
 * Shows KPI cards, active disaster summary, critical zones, and GIS map.
 */
import { useEffect, useState } from 'react'
import {
  AlertTriangle, Users, MapPin, Package, Zap,
  Activity, CheckCircle2, TrendingUp, RefreshCw,
} from 'lucide-react'
import { KpiCard, PriorityBadge, DataSourceBadge, Spinner, Card, EmptyState } from '../components/UI'
import DisasterMap from '../components/Map/DisasterMap'
import api from '../services/api'

export default function Dashboard() {
  const [summary, setSummary] = useState(null)
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const [lastRefresh, setLastRefresh] = useState(() => new Date())

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/api/analytics/summary'),
      api.get('/api/zones?priority=CRITICAL'),
    ])
      .then(([summaryResp, zonesResp]) => {
        if (!active) return
        setSummary(summaryResp.data)
        setZones(zonesResp.data.slice(0, 8))
        setLastRefresh(new Date())
      })
      .catch((err) => console.error('Dashboard fetch error:', err))
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshTick])

  const handleRefresh = () => {
    setLoading(true)
    setRefreshTick((t) => t + 1)
  }

  if (loading && !summary) {
    return (
      <div className="flex items-center justify-center h-72">
        <div className="text-center">
          <Spinner size="lg" />
          <p className="text-[#5B1A03] font-bold text-sm mt-4">Initializing command dashboard...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 animate-fade-up">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Command <span className="text-[#EE7022]">Dashboard</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-0.5">
            Real-time disaster response coordination · Updated {lastRefresh.toLocaleTimeString()}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="btn-secondary flex items-center gap-2 px-4 py-2 text-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Telemetry
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Active Disasters" value={summary?.active_disasters ?? 0} icon={AlertTriangle} variant="orange" subtitle="Requiring response" delay={0} />
        <KpiCard title="Affected Population" value={summary?.total_affected_population?.toLocaleString() ?? '0'} icon={Users} variant="gold" subtitle="Across all zones" delay={40} />
        <KpiCard title="Critical Zones" value={summary?.critical_zones ?? 0} icon={MapPin} variant="brown" subtitle={`${summary?.high_zones ?? 0} HIGH priority`} delay={80} />
        <KpiCard title="Total Zones" value={summary?.total_zones ?? 0} icon={Activity} variant="cream" subtitle="Monitored areas" delay={120} />
        <KpiCard title="Available Resources" value={summary?.available_resources?.toLocaleString() ?? '0'} icon={Package} variant="cream" subtitle="Units across all depots" delay={160} />
        <KpiCard title="Allocated Resources" value={summary?.allocated_resources?.toLocaleString() ?? '0'} icon={Zap} variant="gold" subtitle={`${summary?.resource_utilization_pct ?? 0}% utilization`} delay={200} />
        <KpiCard title="Active Missions" value={summary?.active_missions ?? 0} icon={TrendingUp} variant="orange" subtitle="Ongoing dispatches" delay={240} />
        <KpiCard title="Completed Missions" value={summary?.completed_missions ?? 0} icon={CheckCircle2} variant="brown" subtitle="Closed rescues" delay={280} />
      </div>

      {/* Active Disasters Strip */}
      {summary?.active_disasters_detail?.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-1 animate-fade-up">
          {summary.active_disasters_detail.map((d) => (
            <div
              key={d.id}
              className="aegis-card flex-shrink-0 flex items-center gap-3.5 px-4 py-3 border-l-4 border-l-[#EE7022]"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#EE7022]" />
              <div>
                <p className="text-sm font-extrabold text-[#5B1A03]">{d.name}</p>
                <div className="flex items-center gap-2 text-xs text-[#5B1A03] mt-0.5">
                  <span>{d.type}</span>
                  <span>·</span>
                  <span className="font-bold text-[#EE7022]">Severity {d.severity}/10</span>
                  <DataSourceBadge type={d.data_source_type} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Map + Critical Zones */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2">
          <Card title="Geospatial Overview" subtitle="Affected impact zones, epicenters & relief depots">
            <div className="p-3">
              <DisasterMap height="420px" />
            </div>
            <div className="px-5 py-3 border-t border-[#FFC15C] flex flex-wrap items-center gap-4 text-xs font-bold text-[#5B1A03]">
              {[
                ['CRITICAL', '#EE7022', '#EE7022'],
                ['HIGH', '#FFC15C', '#EE7022'],
                ['MEDIUM', '#FFF4D2', '#FFC15C'],
                ['LOW', '#FFFFFF', '#FFC15C'],
              ].map(([label, bg, border]) => (
                <div key={label} className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 rounded" style={{ background: bg, border: `1.5px solid ${border}` }} />
                  {label}
                </div>
              ))}
              <div className="flex items-center gap-3 ml-auto">
                <span>🏭 Warehouse</span>
                <span>🏥 Hospital</span>
                <span>⛺ Shelter</span>
              </div>
            </div>
          </Card>
        </div>

        <Card title="Critical Zones" subtitle="Highest priority grid cells" className="overflow-hidden">
          {zones.length === 0 ? (
            <EmptyState icon={MapPin} message="No critical zones" sub="Generate zones from a disaster" />
          ) : (
            <div className="divide-y divide-[#FFC15C] max-h-[470px] overflow-y-auto">
              {zones.map((zone) => (
                <div key={zone.id} className="px-5 py-3.5 hover:bg-[#FFF4D2] transition-colors">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-sm font-extrabold text-[#5B1A03]">{zone.zone_code}</span>
                    <PriorityBadge priority={zone.priority} />
                  </div>
                  <div className="w-full h-2 bg-[#FFF4D2] border border-[#FFC15C] rounded-full overflow-hidden mb-2">
                    <div
                      className="h-full rounded-full bg-[#EE7022] transition-all duration-500"
                      style={{ width: `${Math.min(100, zone.impact_score || 0)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-[#5B1A03]">
                    <span>Pop: <strong>{zone.population?.toLocaleString()}</strong></span>
                    <span>Impact: <strong className="text-[#EE7022]">{zone.impact_score?.toFixed(1)}</strong></span>
                    <span>Damage: <strong>{zone.damage_pct?.toFixed(0)}%</strong></span>
                    <span>Vuln: <strong>{zone.vulnerability_score?.toFixed(1)}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
