import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Popup } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Sparkles, CheckCircle2, XCircle, Copy, Users, Package,
  Send, Radio, RefreshCw, AlertTriangle,
} from 'lucide-react'
import api from '../services/api'
import { getWsBaseUrl } from '../services/ws'
import { Card, Spinner, Alert, StatusBadge } from '../components/UI'
import PublicReportStats from '../components/UI/PublicReportStats'
import FieldTeamsManager from '../components/Coordinator/FieldTeamsManager'
import {
  INCOMING_REPORT_STATUSES,
  TEAM_SENT_REPORT_STATUSES,
  CLOSED_REPORT_STATUSES,
} from '../utils/reportStats'

const TABS = [
  { key: 'incoming', label: 'Incoming & Verification' },
  { key: 'dispatch', label: 'Resource & Team Dispatch' },
  { key: 'active', label: 'Active Missions & Tracking' },
  { key: 'teams', label: 'Field Teams & Members' },
  { key: 'history', label: 'Mission History' },
]

const DISASTER_PIN = L.divIcon({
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

export default function CoordinatorOps() {
  const [tab, setTab] = useState('incoming')
  const [queueView, setQueueView] = useState('incoming')
  const [reports, setReports] = useState([])
  const [missions, setMissions] = useState([])
  const [fieldTeams, setFieldTeams] = useState([])
  const [availableResources, setAvailableResources] = useState([])
  const [selectedReport, setSelectedReport] = useState(null)
  const [recommendations, setRecommendations] = useState(null)
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)

  const [verifiedSeverity, setVerifiedSeverity] = useState('')
  const [severityReason, setSeverityReason] = useState('')
  const [rejectReason, setRejectReason] = useState('')

  const [selectedTeamId, setSelectedTeamId] = useState('')
  const [resourceAlloc, setResourceAlloc] = useState({})
  const [instructions, setInstructions] = useState('')
  const [dispatching, setDispatching] = useState(false)

  const [reqName, setReqName] = useState('')
  const [reqType, setReqType] = useState('MEDICAL')
  const [reqQty, setReqQty] = useState('')
  const [reqReason, setReqReason] = useState('')

  const loadData = async () => {
    try {
      const [repRes, msnRes, invRes, teamRes] = await Promise.all([
        api.get('/api/reports'),
        api.get('/api/missions'),
        api.get('/api/resources/available'),
        api.get('/api/field-teams'),
      ])
      setReports(repRes.data)
      setMissions(msnRes.data)
      setAvailableResources(invRes.data)
      setFieldTeams(teamRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    const token = localStorage.getItem('access_token')
    if (!token) return
    const ws = new WebSocket(`${getWsBaseUrl()}/api/ws/staff?token=${encodeURIComponent(token)}`)
    ws.onmessage = () => loadData()
    return () => ws.close()
  }, [])

  const buildAutoAllocMap = (recData, invList) => {
    const initialAlloc = {}
    const invMap = new Map((invList || availableResources).map((r) => [r.id, r]))
    for (const rec of recData?.analysis?.recommended_resources_json || []) {
      if (rec.resource_id && rec.recommended_quantity > 0) {
        const inv = invMap.get(rec.resource_id)
        const avail = inv ? inv.available_quantity : rec.available_quantity
        if (avail > 0) {
          initialAlloc[rec.resource_id] = Math.min(rec.recommended_quantity, avail)
        }
      }
    }
    return initialAlloc
  }

  const selectReport = async (rep) => {
    setSelectedReport(rep)
    setVerifiedSeverity(String(rep.verified_severity ?? rep.reported_severity))
    setSeverityReason(rep.severity_reason || '')
    setMsg(null)
    try {
      const recResp = await api.get(`/api/reports/${rep.report_id}/recommendations`)
      setRecommendations(recResp.data)
      setResourceAlloc(buildAutoAllocMap(recResp.data, availableResources))
      const bestAvail = (recResp.data.recommended_teams || []).find((t) => t.availability_status === 'AVAILABLE')
      setSelectedTeamId(bestAvail ? String(bestAvail.id) : '')
      const popEst = recResp.data.analysis?.nearby_context_json?.location_population?.estimated_exposed_population
      const nearest = recResp.data.analysis?.nearby_context_json?.nearest_depots?.[0]
      setInstructions(
        `Respond to ${rep.disaster_type} near ${rep.address || 'reported site'}. ` +
        (popEst ? `Est. ~${popEst} exposed. ` : '') +
        (nearest ? `Stage supplies from ${nearest.name} (${nearest.distance_km} km).` : '')
      )
    } catch (err) {
      console.error(err)
    }
  }

  const handleVerify = async () => {
    if (!selectedReport) return
    try {
      const resp = await api.patch(`/api/reports/${selectedReport.report_id}/verify`, {
        verified_severity: parseFloat(verifiedSeverity),
        severity_reason: severityReason || 'Coordinator verified severity',
      })
      setMsg({ type: 'success', text: `Report ${selectedReport.report_id} verified.` })
      setSelectedReport(resp.data)
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Verification failed' })
    }
  }

  const handleOutcome = async (outcome, dupId = null) => {
    if (!selectedReport) return
    const reason = rejectReason.trim() || `Marked as ${outcome} by coordinator`
    try {
      const resp = await api.patch(`/api/reports/${selectedReport.report_id}/reject`, {
        outcome,
        reason,
        duplicate_of_report_id: dupId,
      })
      setMsg({ type: 'success', text: `Report marked as ${outcome}.` })
      setSelectedReport(resp.data)
      setRejectReason('')
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Action failed' })
    }
  }

  const handleReanalyze = async () => {
    if (!selectedReport) return
    await api.post(`/api/reports/${selectedReport.report_id}/analyze`)
    await selectReport(selectedReport)
    setMsg({ type: 'success', text: 'AI advisory analysis refreshed.' })
  }

  const handleDispatch = async (e) => {
    e.preventDefault()
    if (!selectedReport || !selectedTeamId) {
      setMsg({ type: 'error', text: 'Please select a verified report and an available field team.' })
      return
    }
    setDispatching(true)
    setMsg(null)
    try {
      const resources = Object.entries(resourceAlloc)
        .map(([rid, qty]) => ({ resource_id: parseInt(rid, 10), quantity: parseFloat(qty) }))
        .filter((item) => item.quantity > 0)

      const resp = await api.post('/api/missions', {
        report_id: selectedReport.id,
        team_id: parseInt(selectedTeamId, 10),
        instructions: instructions || `Respond to ${selectedReport.disaster_type} at ${selectedReport.address}`,
        resources,
      })
      setMsg({ type: 'success', text: `Mission ${resp.data.mission_id} dispatched to ${resp.data.team_name}!` })
      setInstructions('')
      setSelectedReport(null)
      setRecommendations(null)
      await loadData()
      setTab('active')
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Dispatch failed' })
    } finally {
      setDispatching(false)
    }
  }

  const handleRequestAdditional = async (e) => {
    e.preventDefault()
    const activeForReport = missions.find((m) => m.report_id === selectedReport?.id)
    const targetMission = activeForReport || missions[0]
    if (!targetMission) {
      setMsg({ type: 'error', text: 'Dispatch or select a mission before submitting an additional resource request.' })
      return
    }
    try {
      await api.post(`/api/missions/${targetMission.mission_id}/resource-request`, {
        resource_type: reqType,
        resource_name: reqName,
        requested_quantity: parseFloat(reqQty),
        reason: reqReason,
        report_id: selectedReport?.id,
      })
      setMsg({ type: 'success', text: 'Additional resource request sent to Admin.' })
      setReqName('')
      setReqQty('')
      setReqReason('')
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Request failed' })
    }
  }

  const incomingReports = reports.filter((r) => INCOMING_REPORT_STATUSES.includes(r.status))
  const teamSentReports = reports.filter((r) => TEAM_SENT_REPORT_STATUSES.includes(r.status))
  const closedReports = reports.filter((r) => CLOSED_REPORT_STATUSES.includes(r.status))
  const displayedReports =
    queueView === 'incoming'
      ? incomingReports
      : queueView === 'dispatched'
      ? teamSentReports
      : queueView === 'closed'
      ? closedReports
      : reports

  const activeMissions = missions.filter((m) => !['COMPLETED', 'CANCELLED', 'REJECTED', 'REASSIGNED'].includes(m.status))
  const historyMissions = missions.filter((m) => ['COMPLETED', 'CANCELLED', 'REJECTED', 'REASSIGNED'].includes(m.status))

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Coordinator <span className="text-[#EE7022]">Operations Center</span>
          </h1>
          <p className="text-[#5B1A03] text-sm mt-0.5">
            Verify citizen reports, review AI recommendations, allocate inventory, and dispatch rescue teams
          </p>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Public Reports Statistics */}
      <PublicReportStats reports={reports} />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              tab === t.key ? 'btn-primary' : 'btn-outline'
            }`}
          >
            {t.label}
            {t.key === 'incoming' && incomingReports.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[10px]">
                {incomingReports.length}
              </span>
            )}
            {t.key === 'active' && activeMissions.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[10px]">
                {activeMissions.length}
              </span>
            )}
            {t.key === 'teams' && fieldTeams.length > 0 && (
              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[10px]">
                {fieldTeams.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {msg && <Alert type={msg.type} message={msg.text} onClose={() => setMsg(null)} />}

      {/* Tab 1: Incoming & Verification */}
      {tab === 'incoming' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card
            title={
              queueView === 'incoming'
                ? 'Incoming Public Reports'
                : queueView === 'dispatched'
                ? 'Reports With Team Sent'
                : queueView === 'closed'
                ? 'Completed & Closed Reports'
                : 'All Public Reports'
            }
            subtitle={
              queueView === 'incoming'
                ? 'Awaiting verification or team dispatch · sorted by AI priority'
                : queueView === 'dispatched'
                ? 'Rescue team already assigned or active in the field'
                : queueView === 'closed'
                ? 'Completed, duplicate, rejected, or cancelled reports'
                : 'All citizen reports sorted by AI priority & submission time'
            }
            className="lg:col-span-5 overflow-hidden"
          >
            <div className="px-4 py-2.5 border-b border-[#FFC15C] bg-[#FFF4D2] flex flex-wrap gap-1.5">
              {[
                { key: 'incoming', label: `Incoming (${incomingReports.length})` },
                { key: 'dispatched', label: `Team Sent (${teamSentReports.length})` },
                { key: 'closed', label: `Closed (${closedReports.length})` },
                { key: 'all', label: `All (${reports.length})` },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setQueueView(pill.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    queueView === pill.key
                      ? 'bg-[#EE7022] text-[#FFFFFF]'
                      : 'bg-[#FFFFFF] text-[#5B1A03] border border-[#FFC15C] hover:bg-[#FFC15C]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
            <div className="divide-y divide-[#FFC15C] max-h-[600px] overflow-y-auto">
              {displayedReports.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-[#5B1A03]">
                    {queueView === 'incoming'
                      ? 'No pending incoming reports awaiting team dispatch.'
                      : 'No reports in this category.'}
                  </p>
                  {queueView === 'incoming' && teamSentReports.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setQueueView('dispatched')}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      View {teamSentReports.length} Team Sent Report{teamSentReports.length === 1 ? '' : 's'}
                    </button>
                  )}
                </div>
              ) : displayedReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectReport(r)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selectedReport?.id === r.id ? 'bg-[#FFF4D2] border-l-4 border-l-[#EE7022]' : 'hover:bg-[#FFF4D2]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#EE7022]">{r.report_id}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[11px] font-extrabold">
                      Priority {r.priority_score?.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#5B1A03] mt-1">{r.disaster_type} · Sev {r.reported_severity}/10</p>
                  <p className="text-xs text-[#5B1A03] truncate mt-0.5">{r.address || r.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={r.status} />
                      {r.assigned_team_name && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03] font-bold">
                          {r.assigned_team_name}
                        </span>
                      )}
                    </div>
                    <span className="text-[#5B1A03]">{new Date(r.created_at).toLocaleTimeString()}</span>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          <Card title="Verification & AI Triage Panel" className="lg:col-span-7 p-5">
            {!selectedReport ? (
              <p className="text-sm text-[#5B1A03] py-16 text-center">
                Select a report from the list to verify details, check duplicates, and review AI recommendations.
              </p>
            ) : (
              <div className="space-y-4">
                {TEAM_SENT_REPORT_STATUSES.includes(selectedReport.status) && (
                  <Alert
                    type="info"
                    message={`Team already sent: ${selectedReport.assigned_team_name || 'Assigned unit'}${selectedReport.active_mission_id ? ` (${selectedReport.active_mission_id})` : ''}. Monitor progress in Active Missions or proceed to dispatch an additional support team if required.`}
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FFC15C] pb-3">
                  <div>
                    <span className="text-xs text-[#EE7022] font-extrabold">{selectedReport.report_id}</span>
                    <h2 className="text-lg font-extrabold text-[#5B1A03]">{selectedReport.disaster_type}</h2>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={handleReanalyze} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Re-Analyze
                    </button>
                    <button type="button" onClick={() => setTab('dispatch')} className="btn-primary px-4 py-2 text-xs">
                      Proceed to Dispatch →
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="aegis-surface-cream p-3.5 space-y-1.5">
                    <p className="font-extrabold uppercase tracking-wider text-[#5B1A03]">Citizen Reported Info</p>
                    <p className="text-[#5B1A03]">{selectedReport.description}</p>
                    <p className="text-[#5B1A03]">Location: <strong>{selectedReport.address}</strong></p>
                    <p className="text-[#5B1A03]">Reported Severity: <strong className="text-[#EE7022]">{selectedReport.reported_severity}/10</strong></p>
                    <p className="text-[#5B1A03]">Affected: {selectedReport.affected_people ?? 'N/A'} · Injured: {selectedReport.injured_people ?? 'N/A'}</p>
                  </div>

                  {recommendations?.analysis && (
                    <div className="aegis-surface-cream p-3.5 space-y-1.5 border border-[#EE7022]">
                      <p className="font-extrabold uppercase tracking-wider text-[#EE7022] flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" /> AI Recommendation (Advisory)
                      </p>
                      <p className="text-[#5B1A03]">
                        Suggested Severity: <strong>{recommendations.analysis.suggested_severity}/10</strong> · Priority <strong>{recommendations.analysis.priority_score}/100</strong>
                      </p>
                      <p className="text-[#5B1A03]">
                        Team Type: <strong>{recommendations.analysis.recommended_team_type}</strong> ({recommendations.analysis.recommended_personnel} personnel)
                      </p>
                      <p className="text-[#5B1A03] text-[11px]">{recommendations.analysis.reasoning}</p>
                    </div>
                  )}
                </div>

                {recommendations?.analysis?.potential_duplicates_json?.length > 0 && (
                  <div className="bg-[#FFC15C] border border-[#EE7022] rounded-xl p-3.5 space-y-2">
                    <p className="text-xs font-extrabold text-[#5B1A03] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[#EE7022]" /> Potential Duplicate Reports Detected
                    </p>
                    {recommendations.analysis.potential_duplicates_json.map((dup) => (
                      <div key={dup.report_id} className="flex items-center justify-between text-xs bg-[#FFFFFF] p-2.5 rounded-lg border border-[#FFC15C]">
                        <span className="font-bold text-[#5B1A03]">
                          {dup.report_id} ({dup.disaster_type}) · {dup.distance_km} km away · {(dup.text_similarity * 100).toFixed(0)}% match
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOutcome('DUPLICATE', dup.id)}
                          className="btn-primary px-2.5 py-1 text-xs"
                        >
                          <Copy className="w-3 h-3 inline mr-1" /> Mark Duplicate
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="aegis-surface-cream p-4 space-y-3">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03]">Coordinator Verification</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-bold text-[#5B1A03] block mb-1">Verified Severity (1–10)</label>
                      <input type="number" min="1" max="10" step="0.5" value={verifiedSeverity} onChange={(e) => setVerifiedSeverity(e.target.value)} className="aegis-input" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-[#5B1A03] block mb-1">Verification / Severity Reason</label>
                      <input type="text" value={severityReason} onChange={(e) => setSeverityReason(e.target.value)} placeholder="Reason for verification or adjustment..." className="aegis-input" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleVerify} className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Verify Report
                    </button>
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Rejection / clarification reason..."
                      className="aegis-input flex-1 min-w-[180px]"
                    />
                    <button type="button" onClick={() => handleOutcome('NEEDS_INFO')} className="btn-secondary px-3 py-2 text-xs">
                      Request Info
                    </button>
                    <button type="button" onClick={() => handleOutcome('REJECTED')} className="btn-outline px-3 py-2 text-xs">
                      <XCircle className="w-3.5 h-3.5 inline mr-1 text-[#EE7022]" /> Reject
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab 2: Resource & Team Dispatch */}
      {tab === 'dispatch' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {!selectedReport ? (
            <Card className="lg:col-span-12 p-8 text-center">
              <p className="text-sm font-bold text-[#5B1A03]">Select a report in the Incoming & Verification tab first to allocate resources and dispatch a team.</p>
            </Card>
          ) : (
            <>
              <form onSubmit={handleDispatch} className="lg:col-span-8 aegis-card p-6 space-y-5">
                <div className="border-b border-[#FFC15C] pb-3">
                  <span className="text-xs text-[#EE7022] font-extrabold">{selectedReport.report_id}</span>
                  <h2 className="text-lg font-extrabold text-[#5B1A03]">Allocate Resources & Dispatch Rescue Team</h2>
                </div>

                {recommendations?.analysis && (
                  <div className="aegis-surface-cream p-4 space-y-3 text-xs border border-[#EE7022]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#EE7022]" /> AI Location & Population Logistics Plan (Advisory)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setResourceAlloc(buildAutoAllocMap(recommendations, availableResources))}
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          Auto-Fill All by AI
                        </button>
                        <button
                          type="button"
                          onClick={() => setResourceAlloc({})}
                          className="btn-outline px-3 py-1.5 text-xs"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-[#FFFFFF] rounded-xl p-3 border border-[#FFC15C]">
                        <p className="font-bold text-[#EE7022]">Est. Exposed Population</p>
                        <p className="font-extrabold text-[#5B1A03] text-sm mt-0.5">
                          {recommendations.analysis.nearby_context_json?.location_population?.estimated_exposed_population?.toLocaleString() ?? '—'}{' '}
                          <span className="text-[11px] font-semibold">
                            ({recommendations.analysis.nearby_context_json?.location_population?.estimated_vulnerable_population ?? 0} vulnerable)
                          </span>
                        </p>
                      </div>
                      <div className="bg-[#FFFFFF] rounded-xl p-3 border border-[#FFC15C]">
                        <p className="font-bold text-[#EE7022]">Nearest Supply Depot</p>
                        <p className="font-bold text-[#5B1A03] truncate mt-0.5">
                          {recommendations.analysis.nearby_context_json?.nearest_depots?.[0]
                            ? `${recommendations.analysis.nearby_context_json.nearest_depots[0].name} (${recommendations.analysis.nearby_context_json.nearest_depots[0].distance_km} km)`
                            : 'No active depot'}
                        </p>
                      </div>
                      <div className="bg-[#FFFFFF] rounded-xl p-3 border border-[#FFC15C]">
                        <p className="font-bold text-[#EE7022]">Recommended Personnel</p>
                        <p className="font-extrabold text-[#5B1A03] text-sm mt-0.5">
                          {recommendations.analysis.recommended_personnel} responders
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#5B1A03]">{recommendations.analysis.reasoning}</p>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-[#EE7022]" /> Available Inventory Allocation
                    </h3>
                    <span className="text-xs font-bold text-[#EE7022]">
                      {Object.values(resourceAlloc).filter((v) => parseFloat(v) > 0).length} items pre-filled
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {(() => {
                      const recMap = new Map(
                        (recommendations?.analysis?.recommended_resources_json || [])
                          .filter((r) => r.resource_id)
                          .map((r, idx) => [r.resource_id, { ...r, rank: idx }])
                      )
                      const sortedResources = [...availableResources].sort((a, b) => {
                        const ra = recMap.get(a.id)
                        const rb = recMap.get(b.id)
                        const da = ra?.depot_distance_km ?? 9999
                        const db = rb?.depot_distance_km ?? 9999
                        if ((ra?.recommended_quantity || 0) > 0 && !(rb?.recommended_quantity || 0)) return -1
                        if (!(ra?.recommended_quantity || 0) && (rb?.recommended_quantity || 0) > 0) return 1
                        return da - db
                      })
                      return sortedResources.map((res) => {
                        const rec = recMap.get(res.id)
                        const currentVal = resourceAlloc[res.id] ?? 0
                        const isAiFilled = parseFloat(currentVal) > 0 && (rec?.recommended_quantity || 0) > 0
                        return (
                          <div
                            key={res.id}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                              isAiFilled
                                ? 'bg-[#FFF4D2] border-[#EE7022]'
                                : 'bg-[#FFFFFF] border-[#FFC15C]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#5B1A03] truncate">{res.name}</p>
                              <p className="text-[11px] text-[#5B1A03] truncate">
                                {rec?.depot_name || res.depot_name || 'Depot'}
                                {rec?.depot_distance_km != null ? ` · ${rec.depot_distance_km} km` : ''}
                              </p>
                              <p className="text-[#5B1A03] mt-0.5">
                                Avail: <strong>{res.available_quantity}</strong> {res.unit}
                                {rec && rec.recommended_quantity > 0 && (
                                  <span className="text-[#EE7022] ml-1.5 font-extrabold">· AI Rec: {rec.recommended_quantity}</span>
                                )}
                              </p>
                            </div>
                            <input
                              type="number"
                              min="0"
                              max={res.available_quantity}
                              value={currentVal}
                              onChange={(e) => setResourceAlloc({ ...resourceAlloc, [res.id]: e.target.value })}
                              className="w-20 aegis-input text-right font-bold"
                            />
                          </div>
                        )
                      })
                    })()}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#EE7022]" /> Recommended Field Teams
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(recommendations?.recommended_teams || []).map((t) => {
                      const isAvail = t.availability_status === 'AVAILABLE'
                      const isPicked = selectedTeamId === String(t.id)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={!isAvail}
                          onClick={() => setSelectedTeamId(String(t.id))}
                          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer disabled:bg-[#FFFFFF] disabled:border-[#FFC15C] disabled:cursor-not-allowed ${
                            isPicked
                              ? 'bg-[#FFC15C] border-[#EE7022] text-[#5B1A03]'
                              : 'bg-[#FFF4D2] border-[#FFC15C] text-[#5B1A03] hover:border-[#EE7022]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-extrabold text-[#5B1A03]">{t.team_name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-[#FFFFFF] text-[#EE7022] font-extrabold">
                              Score {t.suitability_score}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5B1A03] mt-1">
                            {t.team_code} · Leader: {t.leader_name} · {t.team_strength} staff
                          </p>
                          <p className="text-[11px] font-bold text-[#EE7022] mt-0.5">
                            {t.specialization} · {t.distance_km} km · {t.availability_status}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] block mb-1.5">
                    Rescue Mission Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Specific approach route, hazard warnings, medical priorities..."
                    className="aegis-textarea"
                  />
                </div>

                <button type="submit" disabled={dispatching} className="btn-primary w-full py-3.5 text-sm flex items-center justify-center gap-2">
                  <Send className="w-4 h-4" />
                  {dispatching ? 'Dispatching...' : 'Confirm Allocation & Dispatch Mission'}
                </button>
              </form>

              <form onSubmit={handleRequestAdditional} className="lg:col-span-4 aegis-card p-5 space-y-3 h-fit">
                <h3 className="text-base font-extrabold text-[#5B1A03]">Request Additional Resources</h3>
                <p className="text-xs text-[#5B1A03]">Escalate stock shortages to Admin when inventory is insufficient.</p>
                <select value={reqType} onChange={(e) => setReqType(e.target.value)} className="aegis-select">
                  {['FOOD', 'WATER', 'MEDICAL', 'SHELTER', 'VEHICLE', 'PERSONNEL'].map((t) => <option key={t}>{t}</option>)}
                </select>
                <input type="text" required value={reqName} onChange={(e) => setReqName(e.target.value)} placeholder="Resource name (e.g. Life Jackets)" className="aegis-input" />
                <input type="number" min="1" required value={reqQty} onChange={(e) => setReqQty(e.target.value)} placeholder="Requested quantity" className="aegis-input" />
                <input type="text" value={reqReason} onChange={(e) => setReqReason(e.target.value)} placeholder="Reason" className="aegis-input" />
                <button type="submit" className="btn-secondary w-full py-2.5 text-xs">
                  Send Request to Admin
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Active Missions & Live Tracking */}
      {tab === 'active' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card title="Active Missions" className="lg:col-span-5">
            <div className="p-4 space-y-3 max-h-[500px] overflow-y-auto">
              {activeMissions.length === 0 ? (
                <p className="text-sm text-[#5B1A03] text-center py-8">No active missions.</p>
              ) : activeMissions.map((m) => (
                <div key={m.mission_id} className="aegis-surface-cream p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#EE7022]">{m.mission_id}</span>
                    <StatusBadge status={m.status} />
                  </div>
                  <p className="text-[#5B1A03] font-bold">{m.team_name} → {m.report_code}</p>
                  <p className="text-[#5B1A03]">{m.disaster_type} · {m.disaster_address}</p>
                  {m.is_live_tracking_active && (
                    <p className="text-[#EE7022] font-bold flex items-center gap-1"><Radio className="w-3 h-3" /> Live GPS Active</p>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card title="Coordinator Live Mission Map" className="lg:col-span-7">
            <div className="p-3">
              <div className="h-[460px] rounded-xl overflow-hidden border border-[#FFC15C]">
                <MapContainer center={[16.5, 77.5]} zoom={5} style={{ height: '100%', width: '100%' }}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {activeMissions.map((m) => (
                    <div key={m.mission_id}>
                      {m.disaster_latitude != null && (
                        <Marker position={[m.disaster_latitude, m.disaster_longitude]} icon={DISASTER_PIN}>
                          <Popup><strong>{m.report_code}</strong> ({m.disaster_type})</Popup>
                        </Marker>
                      )}
                      {m.team_latitude != null && (
                        <Marker position={[m.team_latitude, m.team_longitude]} icon={TEAM_PIN}>
                          <Popup><strong>{m.team_name}</strong> ({m.status})</Popup>
                        </Marker>
                      )}
                      {m.team_latitude != null && m.disaster_latitude != null && (
                        <Polyline positions={[[m.team_latitude, m.team_longitude], [m.disaster_latitude, m.disaster_longitude]]} pathOptions={{ color: '#EE7022', dashArray: '6,6' }} />
                      )}
                    </div>
                  ))}
                </MapContainer>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 4: Field Teams & Members */}
      {tab === 'teams' && (
        <FieldTeamsManager teams={fieldTeams} onUpdated={loadData} onAlert={setMsg} />
      )}

      {/* Tab 5: Mission History */}
      {tab === 'history' && (
        <Card title="Mission History" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mission ID</th>
                  <th>Report</th>
                  <th>Team</th>
                  <th>Status</th>
                  <th>Assigned</th>
                  <th>Completed</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {historyMissions.map((m) => (
                  <tr key={m.mission_id}>
                    <td className="font-extrabold text-[#EE7022]">{m.mission_id}</td>
                    <td className="font-bold">{m.report_code}</td>
                    <td>{m.team_name}</td>
                    <td><StatusBadge status={m.status} /></td>
                    <td className="text-xs">{new Date(m.assigned_at).toLocaleString()}</td>
                    <td className="text-xs">{m.completed_at ? new Date(m.completed_at).toLocaleString() : '—'}</td>
                    <td className="text-xs max-w-xs truncate">{m.completion_notes || m.rejection_reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
