import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Search, Eye, ShieldAlert, Sparkles, Users, Package,
  Clock, Lock, Unlock,
} from 'lucide-react'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth.jsx'
import { Card, Spinner, EmptyState, Alert, Modal, Pagination, StatusBadge } from '../components/UI'
import PublicReportStats from '../components/UI/PublicReportStats'
import AuthorizedImage from '../components/UI/AuthorizedImage'

const DISASTER_TYPES = [
  'EARTHQUAKE', 'FLOOD', 'FIRE', 'CYCLONE', 'LANDSLIDE',
  'BUILDING_COLLAPSE', 'ROAD_ACCIDENT', 'INDUSTRIAL_ACCIDENT', 'OTHER',
]

const STATUS_LIST = [
  'SUBMITTED', 'UNDER_VERIFICATION', 'VERIFIED', 'TEAM_ASSIGNED',
  'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESCUE_IN_PROGRESS',
  'COMPLETED', 'DUPLICATE', 'REJECTED', 'CANCELLED', 'NEEDS_INFO',
]

const PIN = L.divIcon({
  html: `<div class="epicenter-marker"><div class="ring"></div><div class="core"></div></div>`,
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const PAGE_SIZE = 10

export default function AdminReports() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const [reports, setReports] = useState([])
  const [allReports, setAllReports] = useState([])
  const [teams, setTeams] = useState([])
  const [coordinators, setCoordinators] = useState([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({
    search: '', disaster_type: '', status: '', min_severity: '', team_id: '', date_from: '',
  })
  const [selected, setSelected] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [coordChoice, setCoordChoice] = useState('')
  const [reassignTeamId, setReassignTeamId] = useState('')
  const [reassignReason, setReassignReason] = useState('')
  const [feedback, setFeedback] = useState(null)

  const loadReports = async () => {
    setLoading(true)
    try {
      const p = new URLSearchParams()
      if (filters.search) p.set('search', filters.search)
      if (filters.disaster_type) p.set('disaster_type', filters.disaster_type)
      if (filters.status) p.set('status', filters.status)
      if (filters.min_severity) p.set('min_severity', filters.min_severity)
      if (filters.team_id) p.set('team_id', filters.team_id)
      if (filters.date_from) p.set('date_from', new Date(filters.date_from).toISOString())

      const [repResp, allRepResp, teamResp] = await Promise.all([
        api.get(`/api/reports?${p}`),
        p.toString() ? api.get('/api/reports') : Promise.resolve(null),
        api.get('/api/field-teams'),
      ])
      setReports(repResp.data)
      setAllReports(allRepResp ? allRepResp.data : repResp.data)
      setTeams(teamResp.data)
      setPage(1)

      if (isAdmin) {
        const usersResp = await api.get('/api/auth/users').catch(() => ({ data: [] }))
        setCoordinators((usersResp.data || []).filter((u) => ['ADMIN', 'COORDINATOR'].includes(u.role)))
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReports()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.disaster_type, filters.status, filters.min_severity, filters.team_id, filters.date_from])

  const openDetail = async (reportId) => {
    setDetailLoading(true)
    setFeedback(null)
    try {
      const resp = await api.get(`/api/reports/${reportId}`)
      setSelected(resp.data)
      setCoordChoice(resp.data.report.assigned_coordinator_id || '')
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Failed to load report details' })
    } finally {
      setDetailLoading(false)
    }
  }

  const handleAssignCoordinator = async () => {
    if (!selected || !coordChoice) return
    try {
      await api.patch(`/api/reports/${selected.report.report_id}/assign-coordinator`, {
        coordinator_id: parseInt(coordChoice, 10),
      })
      setFeedback({ type: 'success', text: 'Coordinator assigned and notified.' })
      await openDetail(selected.report.report_id)
      loadReports()
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Failed to assign coordinator' })
    }
  }

  const handleTogglePrecision = async () => {
    if (!selected) return
    try {
      await api.patch(`/api/reports/${selected.report.report_id}/precision`, {
        precision_restricted: !selected.report.precision_restricted,
      })
      await openDetail(selected.report.report_id)
      loadReports()
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Update failed' })
    }
  }

  const handleReassignMission = async (missionId) => {
    if (!reassignTeamId || !reassignReason.trim()) {
      setFeedback({ type: 'error', text: 'Select a new team and enter a reason for reassignment.' })
      return
    }
    try {
      await api.post(`/api/missions/${missionId}/reassign`, {
        new_team_id: parseInt(reassignTeamId, 10),
        reason: reassignReason,
      })
      setFeedback({ type: 'success', text: `Mission ${missionId} reassigned.` })
      setReassignReason('')
      await openDetail(selected.report.report_id)
      loadReports()
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.detail || 'Reassignment failed' })
    }
  }

  const totalPages = Math.max(1, Math.ceil(reports.length / PAGE_SIZE))
  const pagedReports = reports.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
          Public Disaster <span className="text-[#EE7022]">Reports</span>
        </h1>
        <p className="text-[#5B1A03] text-sm mt-0.5">
          All citizen-submitted emergency reports, AI triage priority, assigned teams, and audit history
        </p>
      </div>

      {/* Public Reports Statistics */}
      <PublicReportStats
        reports={allReports}
        filteredCount={
          filters.search || filters.disaster_type || filters.status || filters.min_severity || filters.team_id || filters.date_from
            ? reports.length
            : null
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#EE7022] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && loadReports()}
              placeholder="Search Report ID, address, description..."
              className="aegis-input pl-9"
            />
          </div>
          <select value={filters.disaster_type} onChange={(e) => setFilters({ ...filters, disaster_type: e.target.value })} className="aegis-select">
            <option value="">All Types</option>
            {DISASTER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="aegis-select">
            <option value="">All Statuses</option>
            {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filters.team_id} onChange={(e) => setFilters({ ...filters, team_id: e.target.value })} className="aegis-select">
            <option value="">All Teams</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.team_name}</option>)}
          </select>
          <div className="flex gap-2">
            <input
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
              className="aegis-input flex-1"
              title="From date"
            />
            <button type="button" onClick={loadReports} className="btn-primary px-3.5 text-xs">
              Filter
            </button>
          </div>
        </div>
      </Card>

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : reports.length === 0 ? (
        <Card>
          <EmptyState icon={ShieldAlert} message="No public disaster reports match these filters" sub="Citizen reports submitted from /report appear here automatically" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Report ID</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Severity</th>
                  <th>AI Priority</th>
                  <th>Coordinator</th>
                  <th>Assigned Team</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {pagedReports.map((r) => (
                  <tr key={r.id}>
                    <td className="font-extrabold text-[#EE7022]">{r.report_id}</td>
                    <td className="font-semibold">{r.disaster_type}</td>
                    <td className="max-w-[180px] truncate">{r.address || `${r.latitude.toFixed(3)}, ${r.longitude.toFixed(3)}`}</td>
                    <td className="font-bold">{r.verified_severity ?? r.reported_severity}/10</td>
                    <td>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-xs font-extrabold">
                        {r.priority_score?.toFixed(1)}
                      </span>
                    </td>
                    <td>{r.assigned_coordinator_name || 'Unassigned'}</td>
                    <td className="font-semibold">{r.assigned_team_name || '—'}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="text-xs">{new Date(r.created_at).toLocaleString()}</td>
                    <td className="text-xs">{new Date(r.updated_at).toLocaleString()}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => openDetail(r.report_id)}
                        className="btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </Card>
      )}

      {/* Detail Modal */}
      {(selected || detailLoading) && (
        <Modal
          title={selected ? `${selected.report.report_id} — ${selected.report.disaster_type}` : 'Loading Report'}
          subtitle={selected?.report?.address || 'Reported Location'}
          onClose={() => setSelected(null)}
          maxWidth="max-w-5xl"
        >
          {detailLoading ? (
            <div className="py-16"><Spinner size="lg" /></div>
          ) : selected && (
            <div className="space-y-5">
              {feedback && <Alert type={feedback.type} message={feedback.text} onClose={() => setFeedback(null)} />}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 space-y-4">
                  <div className="aegis-surface-cream p-4 space-y-2 text-sm">
                    <p className="font-medium text-[#5B1A03]">{selected.report.description}</p>
                    <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-[#5B1A03]">
                      <span>Reported Severity: <strong>{selected.report.reported_severity}/10</strong></span>
                      <span>Verified Severity: <strong className="text-[#EE7022]">{selected.report.verified_severity ?? 'Pending'}</strong></span>
                      <span>Affected: <strong>{selected.report.affected_people ?? 'N/A'}</strong></span>
                      <span>Injured: <strong className="text-[#EE7022]">{selected.report.injured_people ?? 'N/A'}</strong></span>
                      <span>Reporter: <strong>{selected.report.reporter_name || 'Restricted/Anon'}</strong></span>
                      <span>Contact: <strong>{selected.report.reporter_contact || 'Restricted/Anon'}</strong></span>
                    </div>
                  </div>

                  <div className="h-56 rounded-xl overflow-hidden border border-[#FFC15C]">
                    <MapContainer
                      center={[selected.report.latitude, selected.report.longitude]}
                      zoom={12}
                      style={{ height: '100%', width: '100%' }}
                    >
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      <Marker position={[selected.report.latitude, selected.report.longitude]} icon={PIN}>
                        <Popup>{selected.report.report_id}</Popup>
                      </Marker>
                    </MapContainer>
                  </div>

                  {selected.report.attachments_json?.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03]">Uploaded Photos</p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {selected.report.attachments_json.map((att) => (
                          <AuthorizedImage
                            key={att.filename}
                            url={att.url}
                            alt={att.original_name}
                            className="w-full h-32 object-cover rounded-xl border border-[#FFC15C]"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 space-y-4">
                  {selected.report.analysis && (
                    <div className="aegis-surface-cream p-4 space-y-2.5 border border-[#EE7022]">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#EE7022]" /> AI Advisory Analysis
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-xs font-extrabold">
                          Priority {selected.report.analysis.priority_score}/100
                        </span>
                      </div>
                      <p className="text-xs text-[#5B1A03]">{selected.report.analysis.reasoning}</p>
                      {selected.report.analysis.recommended_resources_json?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {selected.report.analysis.recommended_resources_json.filter((r) => r.recommended_quantity > 0).map((res, i) => (
                            <span key={i} className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FFFFFF] border border-[#FFC15C] text-[#5B1A03] font-semibold">
                              {res.name}: <strong>{res.recommended_quantity}</strong> {res.unit}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="aegis-card p-4 space-y-3">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#EE7022]">
                        Admin Intervention Controls
                      </h3>
                      <div className="flex gap-2">
                        <select value={coordChoice} onChange={(e) => setCoordChoice(e.target.value)} className="aegis-select flex-1">
                          <option value="">Select Coordinator...</option>
                          {coordinators.map((c) => (
                            <option key={c.id} value={c.id}>{c.full_name || c.username} ({c.role})</option>
                          ))}
                        </select>
                        <button type="button" onClick={handleAssignCoordinator} className="btn-primary px-4 py-2 text-xs">
                          Assign
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleTogglePrecision}
                        className="btn-secondary w-full py-2 text-xs flex items-center justify-center gap-2"
                      >
                        {selected.report.precision_restricted ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        {selected.report.precision_restricted
                          ? 'Public Precision Restricted (Click to Restore Full)'
                          : 'Restrict Public Location Precision'}
                      </button>
                    </div>
                  )}

                  {selected.missions?.length > 0 && (
                    <div className="aegis-card p-4 space-y-3">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#EE7022]" /> Rescue Missions ({selected.missions.length})
                      </h3>
                      {selected.missions.map((m) => (
                        <div key={m.mission_id} className="aegis-surface-cream p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-extrabold text-[#5B1A03]">{m.mission_id} · {m.team_name}</span>
                            <StatusBadge status={m.status} />
                          </div>
                          {m.resources?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {m.resources.map((r, i) => (
                                <span key={i} className="px-2 py-0.5 rounded-lg bg-[#FFFFFF] border border-[#FFC15C] text-[#5B1A03] font-semibold">
                                  <Package className="w-3 h-3 inline mr-1 text-[#EE7022]" />
                                  {r.name}: {r.allocated_quantity} ({r.status})
                                </span>
                              ))}
                            </div>
                          )}
                          {isAdmin && !['COMPLETED', 'CANCELLED', 'REASSIGNED', 'REJECTED'].includes(m.status) && (
                            <div className="pt-2 border-t border-[#FFC15C] flex flex-wrap gap-2">
                              <select value={reassignTeamId} onChange={(e) => setReassignTeamId(e.target.value)} className="aegis-select flex-1">
                                <option value="">Reassign to team...</option>
                                {teams.filter((t) => t.availability_status === 'AVAILABLE' && t.id !== m.team_id).map((t) => (
                                  <option key={t.id} value={t.id}>{t.team_name}</option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={reassignReason}
                                onChange={(e) => setReassignReason(e.target.value)}
                                placeholder="Reason..."
                                className="aegis-input flex-1"
                              />
                              <button type="button" onClick={() => handleReassignMission(m.mission_id)} className="btn-primary px-3 py-2 text-xs">
                                Reassign
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="aegis-card p-4 space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#EE7022]" /> Audit History
                    </h3>
                    <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                      {selected.audit_history.map((a) => (
                        <div key={a.id} className="flex items-center justify-between text-[#5B1A03] py-1.5 border-b border-[#FFF4D2]">
                          <span className="font-bold text-[#EE7022]">{a.action}</span>
                          <span>{new Date(a.timestamp).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
