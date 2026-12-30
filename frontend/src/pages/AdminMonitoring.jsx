import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Popup } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Radio, ShieldAlert, Users, CheckCircle2, XCircle, RefreshCw,
  FileWarning, AlertTriangle, Package, Activity,
} from 'lucide-react'
import api from '../services/api'
import { getWsBaseUrl } from '../services/ws'
import { Card, KpiCard, Spinner, Alert, StatusBadge, ConfirmDialog } from '../components/UI'

const REPORT_PIN = L.divIcon({
  html: `<div class="epicenter-marker"><div class="ring"></div><div class="core"></div></div>`,
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const TEAM_PIN = L.divIcon({
  html: `<div style="width:30px;height:30px;border-radius:9999px;background:#FFFFFF;border:3px solid #EE7022;box-shadow:0 2px 6px #FFC15C;display:flex;align-items:center;justify-content:center;font-size:14px;">🚑</div>`,
  className: '',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

export default function AdminMonitoring() {
  const [missions, setMissions] = useState([])
  const [reports, setReports] = useState([])
  const [teams, setTeams] = useState([])
  const [requests, setRequests] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [wsLive, setWsLive] = useState(false)
  const [msg, setMsg] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)

  const fetchAll = async () => {
    try {
      const [mRes, rRes, tRes, reqRes, audRes, sumRes] = await Promise.all([
        api.get('/api/missions'),
        api.get('/api/reports'),
        api.get('/api/field-teams'),
        api.get('/api/resource-requests'),
        api.get('/api/audit-logs?limit=30').catch(() => ({ data: [] })),
        api.get('/api/analytics/summary').catch(() => ({ data: null })),
      ])
      setMissions(mRes.data)
      setReports(rRes.data)
      setTeams(tRes.data)
      setRequests(reqRes.data)
      setAuditLogs(audRes.data)
      setSummary(sumRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAll()
    const token = localStorage.getItem('access_token')
    if (!token) return
    const ws = new WebSocket(`${getWsBaseUrl()}/api/ws/staff?token=${encodeURIComponent(token)}`)
    ws.onopen = () => setWsLive(true)
    ws.onmessage = () => fetchAll()
    ws.onclose = () => setWsLive(false)
    return () => ws.close()
  }, [])

  const handleReviewRequest = async (reqId, decision) => {
    try {
      await api.patch(`/api/resource-requests/${reqId}/review`, {
        status: decision,
        review_notes: `Reviewed by Admin (${decision})`,
      })
      setMsg({ type: 'success', text: `Resource request ${decision.toLowerCase()}.` })
      fetchAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Review failed' })
    }
  }

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    try {
      await api.patch(`/api/missions/${cancelTarget}/cancel`, { reason: 'Closed/cancelled via Admin Live Monitoring' })
      setMsg({ type: 'success', text: `Mission ${cancelTarget} cancelled and resources returned.` })
      setCancelTarget(null)
      fetchAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Cancel failed' })
    }
  }

  const activeMissions = missions.filter(
    (m) => !['COMPLETED', 'CANCELLED', 'REJECTED', 'REASSIGNED'].includes(m.status)
  )
  const availableTeamsCount = teams.filter((t) => t.availability_status === 'AVAILABLE').length
  const criticalCount = reports.filter((r) => (r.verified_severity ?? r.reported_severity) >= 7.5 || r.priority_score >= 75).length

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Admin Live <span className="text-[#EE7022]">Monitoring</span>
          </h1>
          <p className="text-[#5B1A03] text-sm mt-0.5">
            Active incidents, live field team movement, resource requests, and audit logs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
            wsLive ? 'bg-[#FFC15C] border-[#EE7022] text-[#5B1A03]' : 'bg-[#FFFFFF] border-[#FFC15C] text-[#5B1A03]'
          }`}>
            <Radio className="w-3.5 h-3.5 text-[#EE7022]" />
            {wsLive ? 'WebSocket Live' : 'Standby'}
          </span>
          <button type="button" onClick={fetchAll} className="btn-secondary p-2.5" title="Refresh" aria-label="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {msg && <Alert type={msg.type} message={msg.text} onClose={() => setMsg(null)} />}

      {/* Admin Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <KpiCard title="Total Reports" value={reports.length} icon={FileWarning} variant="cream" />
        <KpiCard title="Active Disasters" value={summary?.active_disasters ?? 0} icon={AlertTriangle} variant="orange" />
        <KpiCard title="Active Missions" value={activeMissions.length} icon={Activity} variant="gold" />
        <KpiCard title="Available Teams" value={availableTeamsCount} icon={Users} variant="cream" />
        <KpiCard title="Resources Avail" value={summary?.available_resources?.toLocaleString() ?? '0'} icon={Package} variant="gold" />
        <KpiCard title="Critical Incidents" value={criticalCount} icon={ShieldAlert} variant="brown" />
      </div>

      {/* Live Map */}
      <Card title="Tactical Operations Map" subtitle={`${reports.length} public reports · ${activeMissions.length} active missions · ${teams.length} field teams`}>
        <div className="p-3">
          <div className="h-[420px] rounded-xl overflow-hidden border border-[#FFC15C]">
            <MapContainer center={[16.5, 77.5]} zoom={5} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {reports.filter((r) => !['COMPLETED', 'REJECTED', 'DUPLICATE'].includes(r.status)).map((r) => (
                <Marker key={`rep-${r.id}`} position={[r.latitude, r.longitude]} icon={REPORT_PIN}>
                  <Popup>
                    <strong>{r.report_id}</strong> ({r.disaster_type})<br />
                    Status: {r.status} · Priority: {r.priority_score}
                  </Popup>
                </Marker>
              ))}
              {teams.filter((t) => t.current_latitude != null && t.current_longitude != null).map((t) => (
                <Marker key={`team-${t.id}`} position={[t.current_latitude, t.current_longitude]} icon={TEAM_PIN}>
                  <Popup>
                    <strong>{t.team_name}</strong> ({t.team_code})<br />
                    Status: {t.availability_status}<br />
                    {t.active_mission_id ? `Mission: ${t.active_mission_id}` : 'Standby'}
                  </Popup>
                </Marker>
              ))}
              {activeMissions.map((m) => (
                m.team_latitude != null && m.disaster_latitude != null ? (
                  <Polyline
                    key={`line-${m.mission_id}`}
                    positions={[[m.team_latitude, m.team_longitude], [m.disaster_latitude, m.disaster_longitude]]}
                    pathOptions={{ color: '#EE7022', weight: 3, dashArray: '6, 6' }}
                  />
                ) : null
              ))}
            </MapContainer>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Missions */}
        <Card title="Active Rescue Missions" subtitle="Intervene, monitor, or close ongoing dispatches">
          <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
            {activeMissions.length === 0 ? (
              <p className="text-sm text-[#5B1A03] text-center py-6">No active missions at this moment.</p>
            ) : activeMissions.map((m) => (
              <div key={m.mission_id} className="aegis-surface-cream p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-[#5B1A03]">{m.mission_id} · {m.report_code}</p>
                  <div className="flex items-center gap-2 text-xs text-[#5B1A03] mt-1">
                    <Users className="w-3.5 h-3.5 text-[#EE7022]" />
                    <span>{m.team_name}</span>
                    <StatusBadge status={m.status} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelTarget(m.mission_id)}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  Close / Cancel
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* Additional Resource Requests */}
        <Card title="Additional Resource Requests" subtitle="Requests escalated by Coordinators or Field Teams">
          <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
            {requests.length === 0 ? (
              <p className="text-sm text-[#5B1A03] text-center py-6">No resource requests submitted.</p>
            ) : requests.map((req) => (
              <div key={req.id} className="aegis-surface-cream p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-[#5B1A03]">{req.resource_name} ({req.requested_quantity})</p>
                  <p className="text-xs text-[#5B1A03] mt-0.5">
                    {req.resource_type} · By {req.requested_by_name}
                  </p>
                  {req.reason && <p className="text-xs text-[#EE7022] mt-0.5">{req.reason}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={req.status} />
                  {req.status === 'PENDING' && (
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => handleReviewRequest(req.id, 'APPROVED')} className="btn-secondary p-1.5" title="Approve">
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => handleReviewRequest(req.id, 'DENIED')} className="btn-primary p-1.5" title="Deny">
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Field Team Availability */}
      <Card title="Field Team Availability" subtitle="Registered rescue units and readiness">
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {teams.map((t) => (
            <div key={t.id} className="aegis-surface-cream p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#5B1A03]">{t.team_code}</span>
                <StatusBadge status={t.availability_status} />
              </div>
              <p className="font-bold text-[#5B1A03]">{t.team_name}</p>
              <p className="text-[#5B1A03]">{t.specialization.replace(/_/g, ' ')} · {t.team_strength} staff</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Audit Log */}
      <Card title="Recent System Audit Log" subtitle="Recorded administrative and operational interventions" className="overflow-hidden">
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="text-xs">{new Date(a.timestamp).toLocaleString()}</td>
                  <td className="text-xs font-semibold">{a.username || 'Public/System'}</td>
                  <td className="text-xs font-extrabold text-[#EE7022]">{a.action}</td>
                  <td className="text-xs font-bold">{a.entity_type}:{a.entity_id}</td>
                  <td className="text-xs truncate max-w-xs">{JSON.stringify(a.details_json)}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr><td colSpan={5} className="text-center py-6 font-bold"><ShieldAlert className="w-4 h-4 inline mr-1 text-[#EE7022]" />No audit records yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {cancelTarget && (
        <ConfirmDialog
          title="Close / Cancel Rescue Mission"
          message={`Are you sure you want to close mission ${cancelTarget}? Any unconsumed allocated resources will be returned to inventory.`}
          confirmLabel="Confirm Close"
          onConfirm={handleConfirmCancel}
          onCancel={() => setCancelTarget(null)}
        />
      )}
    </div>
  )
}
