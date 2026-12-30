/** Analytics / situation report page — strictly styled with the 5 approved palette colors */
import { useEffect, useState } from 'react'
import { Users, Package, AlertTriangle } from 'lucide-react'
import { KpiCard, Card, Spinner, PriorityBadge } from '../components/UI'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, CartesianGrid,
} from 'recharts'
import api from '../services/api'

const PIE_COLORS = ['#EE7022', '#FFC15C', '#FFF4D2', '#FFFFFF']

const TOOLTIP_STYLE = {
  background: '#FFFFFF',
  border: '1px solid #FFC15C',
  borderRadius: 12,
  color: '#5B1A03',
  fontWeight: 700,
}

export default function Analytics() {
  const [summary, setSummary] = useState(null)
  const [resources, setResources] = useState(null)
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      api.get('/api/analytics/summary'),
      api.get('/api/resources/summary'),
      api.get('/api/zones'),
    ])
      .then(([s, r, z]) => {
        setSummary(s.data)
        setResources(r.data)
        setZones(z.data)
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>
  }

  const priorityData = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((p) => ({
    name: p,
    value: zones.filter((z) => z.priority === p).length,
  })).filter((d) => d.value > 0)

  const resourceData = resources
    ? Object.entries(resources.by_type).map(([type, vals]) => ({
        type,
        available: Math.round(vals.available),
        allocated: Math.round(vals.allocated),
      }))
    : []

  const topZones = [...zones]
    .sort((a, b) => b.impact_score - a.impact_score)
    .slice(0, 5)

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
          Analytics & <span className="text-[#EE7022]">Situation Report</span>
        </h1>
        <p className="text-[#5B1A03] text-sm font-medium mt-0.5">Post-event impact telemetry and operational metrics</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Active Disasters" value={summary?.active_disasters} icon={AlertTriangle} variant="orange" delay={0} />
        <KpiCard title="Total Affected" value={summary?.total_affected_population?.toLocaleString()} icon={Users} variant="gold" subtitle="people" delay={40} />
        <KpiCard title="Critical Zones" value={summary?.critical_zones} icon={AlertTriangle} variant="brown" delay={80} />
        <KpiCard title="Resource Utilization" value={`${summary?.resource_utilization_pct}%`} icon={Package} variant="cream" delay={120} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Zone Priority Distribution" subtitle="Breakdown across active impact zones">
          <div className="p-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={priorityData}
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={96}
                  paddingAngle={3}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {priorityData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} stroke="#EE7022" strokeWidth={1.5} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Resource Availability vs Allocation" subtitle="Inventory distribution by category">
          <div className="p-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#FFC15C" />
                <XAxis dataKey="type" tick={{ fill: '#5B1A03', fontSize: 11, fontWeight: 700 }} axisLine={{ stroke: '#FFC15C' }} tickLine={false} />
                <YAxis tick={{ fill: '#5B1A03', fontSize: 11, fontWeight: 700 }} axisLine={{ stroke: '#FFC15C' }} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: '#FFF4D2' }} />
                <Legend />
                <Bar dataKey="available" fill="#FFC15C" stroke="#EE7022" strokeWidth={1} name="Available" radius={[6, 6, 0, 0]} />
                <Bar dataKey="allocated" fill="#EE7022" stroke="#EE7022" strokeWidth={1} name="Allocated" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Top critical zones table */}
      <Card title="Top 5 Zones by Impact Score" subtitle="Highest-severity grid cells requiring priority aid" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Zone</th>
                <th>Priority</th>
                <th>Impact Score</th>
                <th>Population</th>
                <th>Damage %</th>
                <th>Severity</th>
                <th>Vulnerability</th>
              </tr>
            </thead>
            <tbody>
              {topZones.map((zone, i) => (
                <tr key={zone.id}>
                  <td className="font-bold">{i + 1}</td>
                  <td>
                    <p className="font-extrabold text-[#5B1A03] text-sm">{zone.zone_code}</p>
                    <p className="text-xs">{zone.name?.slice(0, 40)}</p>
                  </td>
                  <td><PriorityBadge priority={zone.priority} /></td>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <div className="w-20 h-2 bg-[#FFF4D2] border border-[#FFC15C] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${zone.impact_score}%`,
                            background: zone.impact_score >= 75 ? '#EE7022' : '#FFC15C',
                          }}
                        />
                      </div>
                      <span className="font-extrabold text-sm">{zone.impact_score?.toFixed(1)}</span>
                    </div>
                  </td>
                  <td className="font-bold">{zone.population?.toLocaleString()}</td>
                  <td className="font-bold text-[#EE7022]">{zone.damage_pct?.toFixed(1)}%</td>
                  <td>{zone.disaster_severity?.toFixed(1)}</td>
                  <td className="font-bold">{zone.vulnerability_score?.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Situation Report */}
      <Card title="Situation Report Summary">
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div className="aegis-surface-cream p-4">
              <h4 className="text-[#EE7022] text-xs font-extrabold uppercase tracking-wider mb-3">Disaster Overview</h4>
              <ul className="space-y-2 text-[#5B1A03]">
                <li className="flex justify-between"><span>Active disasters</span><strong>{summary?.active_disasters}</strong></li>
                <li className="flex justify-between"><span>Total zones monitored</span><strong>{summary?.total_zones}</strong></li>
                <li className="flex justify-between"><span>Critical zones</span><strong className="text-[#EE7022]">{summary?.critical_zones}</strong></li>
                <li className="flex justify-between"><span>High priority zones</span><strong>{summary?.high_zones}</strong></li>
              </ul>
            </div>
            <div className="aegis-surface-cream p-4">
              <h4 className="text-[#EE7022] text-xs font-extrabold uppercase tracking-wider mb-3">Population & Logistics</h4>
              <ul className="space-y-2 text-[#5B1A03]">
                <li className="flex justify-between"><span>Total affected</span><strong>{summary?.total_affected_population?.toLocaleString()}</strong></li>
                <li className="flex justify-between"><span>Resource utilization</span><strong>{summary?.resource_utilization_pct}%</strong></li>
                <li className="flex justify-between"><span>Available resources</span><strong>{summary?.available_resources?.toLocaleString()}</strong></li>
                <li className="flex justify-between"><span>Allocated resources</span><strong className="text-[#EE7022]">{summary?.allocated_resources?.toLocaleString()}</strong></li>
              </ul>
            </div>
          </div>
          <div className="pt-4 border-t border-[#FFC15C] text-xs font-semibold text-[#5B1A03]">
            Report generated: {new Date().toLocaleString()} · Aegis AI Command Telemetry
          </div>
        </div>
      </Card>
    </div>
  )
}
