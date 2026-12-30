import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Popup } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  CheckCircle2, XCircle, Play, MapPin, Shield, Radio,
  Bell, RefreshCw, Phone, Users, AlertTriangle, Package,
} from 'lucide-react'
import api from '../services/api'
import { getWsBaseUrl } from '../services/ws'
import { Card, Spinner, Alert, StatusBadge } from '../components/UI'
import AuthorizedImage from '../components/UI/AuthorizedImage'

const TABS = [
  { key: 'assigned', label: 'Assigned Missions' },
  { key: 'active', label: 'Active Mission' },
  { key: 'location', label: 'Live Location' },
  { key: 'history', label: 'Mission History' },
  { key: 'notifications', label: 'Notifications' },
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

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.asin(Math.min(1, Math.sqrt(a)))
}

export default function FieldDashboard() {
  const [tab, setTab] = useState('assigned')
  const [team, setTeam] = useState(null)
  const [missions, setMissions] = useState([])
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)
  const [rejectReasons, setRejectReasons] = useState({})
  const [completionNotes, setCompletionNotes] = useState('')

  const [gpsActive, setGpsActive] = useState(false)
  const [gpsIntervalSec, setGpsIntervalSec] = useState(10)
  const [gpsInfo, setGpsInfo] = useState(null)
  const [gpsError, setGpsError] = useState('')
  const gpsTimerRef = useRef(null)

  const loadAll = async () => {
    try {
      const [teamRes, msnRes, notifRes] = await Promise.all([
        api.get('/api/field-teams/my-team').catch(() => ({ data: null })),
        api.get('/api/missions?my_missions=true'),
        api.get('/api/notifications'),
      ])
      setTeam(teamRes.data)
      setMissions(msnRes.data)
      setNotifications(notifRes.data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    const token = localStorage.getItem('access_token')
    let ws = null
    if (token) {
      ws = new WebSocket(`${getWsBaseUrl()}/api/ws/staff?token=${encodeURIComponent(token)}`)
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data)
          if (payload.event === 'notification') {
            setMsg({ type: 'info', text: payload.data?.title || 'New coordinator dispatch update received.' })
          }
          if (['notification', 'mission_updated', 'team_location'].includes(payload.event)) {
            loadAll()
          }
        } catch {
          // ignore
        }
      }
    }
    return () => {
      if (ws) ws.close()
      if (gpsTimerRef.current) clearInterval(gpsTimerRef.current)
    }
  }, [])

  const assignedMissions = missions.filter((m) => m.status === 'ASSIGNED')
  const activeMission = missions.find((m) =>
    ['ACCEPTED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESCUE_IN_PROGRESS'].includes(m.status)
  )
  const historyMissions = missions.filter((m) =>
    ['COMPLETED', 'REJECTED', 'CANCELLED', 'REASSIGNED'].includes(m.status)
  )

  const sendSingleGpsUpdate = (missionId) => {
    if (!navigator.geolocation) {
      setGpsError('Browser Geolocation API is unavailable on this device.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsError('')
        const payload = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
        }
        try {
          await api.post(`/api/missions/${missionId}/location`, payload)
          setGpsInfo({ ...payload, updatedAt: new Date().toLocaleTimeString() })
        } catch (err) {
          setGpsError(err.response?.data?.detail || 'Failed to send GPS update.')
        }
      },
      (err) => {
        setGpsError(`GPS permission/signal error (${err.message}). Live location paused until granted.`)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const stopGpsSharing = () => {
    if (gpsTimerRef.current) {
      clearInterval(gpsTimerRef.current)
      gpsTimerRef.current = null
    }
    setGpsActive(false)
  }

  const startGpsSharing = (missionId) => {
    stopGpsSharing()
    setGpsActive(true)
    sendSingleGpsUpdate(missionId)
    gpsTimerRef.current = setInterval(() => {
      sendSingleGpsUpdate(missionId)
    }, Math.max(5, gpsIntervalSec) * 1000)
  }

  const runAction = async (missionId, endpoint, body = null, stopGps = false, startGps = false) => {
    setMsg(null)
    try {
      await api.patch(`/api/missions/${missionId}/${endpoint}`, body || {})
      if (stopGps) stopGpsSharing()
      if (startGps) startGpsSharing(missionId)
      setMsg({ type: 'success', text: `Mission ${missionId} updated (${endpoint}).` })
      await loadAll()
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.detail || 'Action rejected' })
    }
  }

  const markRead = async (id) => {
    await api.patch(`/api/notifications/${id}/read`)
    loadAll()
  }

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>

  const liveLat = gpsInfo?.latitude ?? activeMission?.team_latitude ?? team?.current_latitude
  const liveLon = gpsInfo?.longitude ?? activeMission?.team_longitude ?? team?.current_longitude
  const distKm =
    activeMission && liveLat != null && liveLon != null && activeMission.disaster_latitude != null
      ? haversineKm(liveLat, liveLon, activeMission.disaster_latitude, activeMission.disaster_longitude).toFixed(2)
      : null

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Field Team <span className="text-[#EE7022]">Operations</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-0.5">
            {team
              ? `${team.team_name} (${team.team_code}) · ${team.availability_status}${team.contact_phone ? ` · ${team.contact_phone}` : ''}`
              : 'Field Responder Workspace'}
          </p>
        </div>
        <button type="button" onClick={loadAll} className="btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Large Mobile-Friendly Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-xs font-bold cursor-pointer ${
              tab === t.key ? 'btn-primary' : 'btn-outline'
            }`}
          >
            {t.label}
            {t.key === 'assigned' && assignedMissions.length > 0 && (
              <span className="ml-2 px-2 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-[10px]">
                {assignedMissions.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {msg && <Alert type={msg.type} message={msg.text} onClose={() => setMsg(null)} />}

      {/* Tab 1: Assigned Missions */}
      {tab === 'assigned' && (
        <div className="space-y-4">
          {assignedMissions.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-bold text-[#5B1A03]">No pending mission assignments right now.</p>
            </Card>
          ) : assignedMissions.map((m) => (
            <Card key={m.mission_id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-extrabold text-[#EE7022]">{m.mission_id} · Report {m.report_code}</span>
                  <h2 className="text-lg font-extrabold text-[#5B1A03] mt-0.5">{m.disaster_type} — Severity {m.severity}/10</h2>
                  <p className="text-xs font-medium text-[#5B1A03] mt-1">
                    <MapPin className="w-3.5 h-3.5 inline mr-1 text-[#EE7022]" />
                    {m.disaster_address} ({m.disaster_latitude?.toFixed(4)}, {m.disaster_longitude?.toFixed(4)})
                  </p>
                </div>
                <span className="text-xs font-bold text-[#5B1A03] aegis-surface-cream px-3 py-1.5">
                  Coordinator: {m.assigned_by_name}
                </span>
              </div>

              <div className="aegis-surface-cream p-3.5 space-y-1.5 text-xs text-[#5B1A03]">
                <p><strong>Situation:</strong> {m.disaster_description || 'Emergency response required at pinned location.'}</p>
                <div className="flex flex-wrap gap-4 font-bold pt-1">
                  <span>Affected: {m.affected_people ?? 'Unknown'}</span>
                  <span>Injured: {m.injured_people ?? 'Unknown'}</span>
                  {m.reporter_contact && <span>Citizen Phone: {m.reporter_contact}</span>}
                </div>
              </div>

              {m.instructions && (
                <div className="aegis-surface-cream p-3.5 text-xs text-[#5B1A03]">
                  <strong>Instructions:</strong> {m.instructions}
                </div>
              )}

              {m.resources?.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {m.resources.map((r) => (
                    <span key={r.id} className="px-3 py-1 rounded-full bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03] font-bold">
                      {r.resource_name}: {r.allocated_quantity} {r.unit}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-3 border-t border-[#FFC15C]">
                <button
                  type="button"
                  onClick={() => { runAction(m.mission_id, 'accept'); setTab('active') }}
                  className="btn-primary px-6 py-3 text-sm inline-flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" /> Accept Mission
                </button>
                <input
                  type="text"
                  value={rejectReasons[m.mission_id] || ''}
                  onChange={(e) => setRejectReasons({ ...rejectReasons, [m.mission_id]: e.target.value })}
                  placeholder="Reason if rejecting..."
                  className="aegis-input flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    const reason = rejectReasons[m.mission_id]?.trim()
                    if (!reason) {
                      setMsg({ type: 'error', text: 'Please provide a rejection reason.' })
                      return
                    }
                    runAction(m.mission_id, 'reject', { reason })
                  }}
                  className="btn-secondary px-5 py-3 text-sm inline-flex items-center justify-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" /> Reject Mission
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Tab 2: Active Mission Execution */}
      {tab === 'active' && (
        <Card className="p-6 space-y-5">
          {!activeMission ? (
            <p className="text-sm font-bold text-[#5B1A03] text-center py-8">No active accepted mission. Check Assigned Missions first.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFC15C] pb-4">
                <div>
                  <span className="text-xs text-[#EE7022] font-extrabold">{activeMission.mission_id} · Report {activeMission.report_code}</span>
                  <h2 className="text-xl font-extrabold text-[#5B1A03]">{activeMission.disaster_type} · {activeMission.disaster_address}</h2>
                </div>
                <StatusBadge status={activeMission.status} />
              </div>

              {/* Assigned Disaster Details Brief */}
              <div className="aegis-surface-cream p-4 sm:p-5 space-y-4 border border-[#FFC15C]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#EE7022]" /> Assigned Disaster Details
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EE7022] text-[#FFFFFF] text-xs font-extrabold">
                    Severity {activeMission.severity}/10
                  </span>
                </div>

                <p className="text-sm text-[#5B1A03] leading-relaxed font-medium">
                  {activeMission.disaster_description}
                </p>

                {activeMission.additional_info && (
                  <p className="text-xs text-[#5B1A03] bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
                    <strong>Additional Info:</strong> {activeMission.additional_info}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
                    <p className="font-bold text-[#EE7022]">Exact Coordinates</p>
                    <p className="font-extrabold text-[#5B1A03] mt-0.5">
                      {activeMission.disaster_latitude?.toFixed(4)}, {activeMission.disaster_longitude?.toFixed(4)}
                    </p>
                  </div>
                  <div className="bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
                    <p className="font-bold text-[#EE7022]">Affected / Injured</p>
                    <p className="font-extrabold text-[#5B1A03] mt-0.5">
                      {activeMission.affected_people ?? '—'} affected · {activeMission.injured_people ?? '—'} injured
                    </p>
                  </div>
                  <div className="bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
                    <p className="font-bold text-[#EE7022]">Citizen Contact</p>
                    <p className="font-bold text-[#5B1A03] mt-0.5">
                      {activeMission.reporter_name || 'Citizen'}{activeMission.reporter_contact ? ` (${activeMission.reporter_contact})` : ''}
                    </p>
                  </div>
                  <div className="bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
                    <p className="font-bold text-[#EE7022]">Assigned By</p>
                    <p className="font-bold text-[#5B1A03] mt-0.5">{activeMission.assigned_by_name}</p>
                  </div>
                </div>

                {activeMission.instructions && (
                  <div className="bg-[#FFFFFF] p-3.5 rounded-xl border border-[#EE7022] text-xs text-[#5B1A03]">
                    <strong className="text-[#EE7022]">Coordinator Rescue Instructions:</strong> {activeMission.instructions}
                  </div>
                )}

                {activeMission.resources?.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-[#5B1A03] mb-1.5 flex items-center gap-1">
                      <Package className="w-3.5 h-3.5 text-[#EE7022]" /> Allocated Resources & Equipment
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {activeMission.resources.map((r) => (
                        <span key={r.id} className="px-3 py-1 rounded-full bg-[#FFFFFF] border border-[#FFC15C] text-[#5B1A03] font-bold">
                          {r.resource_name}: {r.allocated_quantity} {r.unit}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activeMission.attachments_json?.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-[#5B1A03] mb-1.5">Site Evidence Photos</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {activeMission.attachments_json.map((att, idx) => (
                        <AuthorizedImage key={idx} src={att.url} alt={`Site ${idx + 1}`} className="h-24 w-full object-cover rounded-xl border border-[#FFC15C]" />
                      ))}
                    </div>
                  </div>
                )}

                {team?.members?.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-[#5B1A03] mb-1.5 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[#EE7022]" /> Squad Members & Phones
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {team.members.filter((mem) => mem.is_active).map((mem) => (
                        <span key={mem.id} className="px-3 py-1 rounded-xl bg-[#FFFFFF] border border-[#FFC15C] text-[#5B1A03] font-semibold inline-flex items-center gap-1.5">
                          <strong>{mem.full_name}</strong> ({mem.role_in_team})
                          {mem.phone_number && (
                            <span className="text-[#EE7022] inline-flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {mem.phone_number}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap gap-3">
                {['ACCEPTED', 'DISPATCHED'].includes(activeMission.status) && (
                  <button
                    type="button"
                    onClick={() => runAction(activeMission.mission_id, 'start', null, false, true)}
                    className="btn-primary px-6 py-3.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <Play className="w-4 h-4" /> Start Mission & Begin Live GPS
                  </button>
                )}
                {activeMission.status === 'EN_ROUTE' && (
                  <button
                    type="button"
                    onClick={() => runAction(activeMission.mission_id, 'arrive')}
                    className="btn-primary px-6 py-3.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <MapPin className="w-4 h-4" /> Mark Arrived
                  </button>
                )}
                {activeMission.status === 'ARRIVED' && (
                  <button
                    type="button"
                    onClick={() => runAction(activeMission.mission_id, 'start-rescue')}
                    className="btn-primary px-6 py-3.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <Shield className="w-4 h-4" /> Start Rescue
                  </button>
                )}
              </div>

              {activeMission.status === 'RESCUE_IN_PROGRESS' && (
                <div className="aegis-surface-cream p-4 space-y-3">
                  <label className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03] block">
                    Mission Completion Report
                  </label>
                  <textarea
                    rows={3}
                    value={completionNotes}
                    onChange={(e) => setCompletionNotes(e.target.value)}
                    placeholder="Summarize people rescued, medical aid provided, and site status..."
                    className="aegis-textarea"
                  />
                  <button
                    type="button"
                    onClick={() => runAction(activeMission.mission_id, 'complete', { completion_notes: completionNotes, returned_resources: [] }, true, false)}
                    className="btn-primary w-full sm:w-auto px-6 py-3.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Complete Mission
                  </button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* Tab 3: Live Location Sharing */}
      {tab === 'location' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card title="GPS Telemetry Controls" className="lg:col-span-5">
            <div className="p-5 space-y-4">
              <Alert
                type="info"
                message="Browser-based GPS sharing transmits coordinates while this page remains open and active. Tracking stops automatically when the mission closes or is reassigned."
              />
              {gpsError && <Alert type="warning" message={gpsError} />}

              {!activeMission || !['DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'RESCUE_IN_PROGRESS'].includes(activeMission.status) ? (
                <p className="text-xs font-bold text-[#5B1A03]">Start an accepted mission first to enable authorized GPS sharing.</p>
              ) : (
                <>
                  <div className="flex items-center gap-3 text-xs font-bold text-[#5B1A03]">
                    <label>Update Interval (sec):</label>
                    <input
                      type="number"
                      min="5"
                      max="120"
                      value={gpsIntervalSec}
                      onChange={(e) => setGpsIntervalSec(parseInt(e.target.value, 10) || 10)}
                      className="aegis-input w-24"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    {!gpsActive ? (
                      <button type="button" onClick={() => startGpsSharing(activeMission.mission_id)} className="btn-primary flex-1 py-3 text-sm inline-flex items-center justify-center gap-2">
                        <Radio className="w-4 h-4" /> Start GPS Sharing
                      </button>
                    ) : (
                      <button type="button" onClick={stopGpsSharing} className="btn-secondary flex-1 py-3 text-sm">
                        Pause GPS Sharing
                      </button>
                    )}
                    <button type="button" onClick={() => sendSingleGpsUpdate(activeMission.mission_id)} className="btn-outline px-4 py-3 text-xs">
                      Send Once
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="aegis-surface-cream p-3">
                      <p className="font-bold text-[#EE7022]">Current Coordinates</p>
                      <p className="font-bold text-[#5B1A03] mt-0.5">{liveLat != null ? `${liveLat.toFixed(4)}, ${liveLon.toFixed(4)}` : 'Not acquired'}</p>
                    </div>
                    <div className="aegis-surface-cream p-3">
                      <p className="font-bold text-[#EE7022]">Distance to Disaster</p>
                      <p className="font-bold text-[#5B1A03] mt-0.5">{distKm != null ? `${distKm} km (straight-line)` : '—'}</p>
                    </div>
                    <div className="aegis-surface-cream p-3">
                      <p className="font-bold text-[#EE7022]">Accuracy</p>
                      <p className="font-bold text-[#5B1A03] mt-0.5">{gpsInfo?.accuracy ? `±${gpsInfo.accuracy} m` : '—'}</p>
                    </div>
                    <div className="aegis-surface-cream p-3">
                      <p className="font-bold text-[#EE7022]">Last Updated</p>
                      <p className="font-bold text-[#5B1A03] mt-0.5">{gpsInfo?.updatedAt || 'Standby'}</p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </Card>

          <Card title="Navigation Map" className="lg:col-span-7">
            <div className="p-3">
              <div className="h-96 rounded-xl overflow-hidden border border-[#FFC15C]">
                <MapContainer center={activeMission?.disaster_latitude ? [activeMission.disaster_latitude, activeMission.disaster_longitude] : [15.5, 76.5]} zoom={9} style={{ height: '100%', width: '100%' }}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {activeMission?.disaster_latitude != null && (
                    <Marker position={[activeMission.disaster_latitude, activeMission.disaster_longitude]} icon={DISASTER_PIN}>
                      <Popup>Disaster Site: {activeMission.report_code}</Popup>
                    </Marker>
                  )}
                  {liveLat != null && liveLon != null && (
                    <Marker position={[liveLat, liveLon]} icon={TEAM_PIN}>
                      <Popup>Your Unit ({team?.team_code})</Popup>
                    </Marker>
                  )}
                  {liveLat != null && activeMission?.disaster_latitude != null && (
                    <Polyline positions={[[liveLat, liveLon], [activeMission.disaster_latitude, activeMission.disaster_longitude]]} pathOptions={{ color: '#EE7022', dashArray: '6,6' }} />
                  )}
                </MapContainer>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 4: History */}
      {tab === 'history' && (
        <Card title="Completed & Closed Missions" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mission ID</th>
                  <th>Report</th>
                  <th>Disaster</th>
                  <th>Status</th>
                  <th>Completed</th>
                  <th>Report Notes</th>
                </tr>
              </thead>
              <tbody>
                {historyMissions.map((m) => (
                  <tr key={m.mission_id}>
                    <td className="font-extrabold text-[#EE7022]">{m.mission_id}</td>
                    <td className="font-bold">{m.report_code}</td>
                    <td>{m.disaster_type}</td>
                    <td><StatusBadge status={m.status} /></td>
                    <td className="text-xs">{m.completed_at ? new Date(m.completed_at).toLocaleString() : '—'}</td>
                    <td className="text-xs">{m.completion_notes || m.rejection_reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Tab 5: Notifications */}
      {tab === 'notifications' && (
        <Card title="Field Team Notifications">
          <div className="p-4 space-y-2.5">
            {notifications.length === 0 ? (
              <p className="text-sm font-bold text-[#5B1A03] text-center py-6">No notifications yet.</p>
            ) : notifications.map((n) => (
              <div key={n.id} className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
                n.read_status ? 'bg-[#FFFFFF] border-[#FFC15C]' : 'bg-[#FFF4D2] border-[#EE7022]'
              }`}>
                <div>
                  <p className="text-sm font-extrabold text-[#5B1A03] flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-[#EE7022]" /> {n.title}
                  </p>
                  <p className="text-xs text-[#5B1A03] mt-0.5">{n.message}</p>
                  <p className="text-[11px] font-semibold text-[#EE7022] mt-1">{new Date(n.created_at).toLocaleString()}</p>
                </div>
                {!n.read_status && (
                  <button type="button" onClick={() => markRead(n.id)} className="btn-secondary px-3 py-1.5 text-xs">
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
