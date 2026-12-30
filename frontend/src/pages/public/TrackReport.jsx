import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Navigation, MapPin, Shield, Clock, CheckCircle2, Circle,
  AlertTriangle, Radio, Maximize2, Crosshair, Loader2, RefreshCw, Phone,
} from 'lucide-react'
import api from '../../services/api'
import { getWsBaseUrl } from '../../services/ws'
import { Alert, StatusBadge } from '../../components/UI'

const DISASTER_PIN = L.divIcon({
  html: `<div class="epicenter-marker"><div class="ring"></div><div class="core"></div></div>`,
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const TEAM_PIN = L.divIcon({
  html: `<div style="width:32px;height:32px;border-radius:9999px;background:#FFFFFF;border:3px solid #EE7022;box-shadow:0 2px 6px #FFC15C;display:flex;align-items:center;justify-content:center;font-size:15px;">🚑</div>`,
  className: '',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
})

function formatDuration(mins) {
  if (mins == null) return 'Calculating...'
  const m = Math.round(mins)
  if (m <= 0) return 'At location'
  if (m === 1) return '~1 min'
  if (m < 60) return `~${m} mins`
  const hrs = Math.floor(m / 60)
  const rem = m % 60
  return rem > 0 ? `~${hrs} hr ${rem} min` : `~${hrs} hr`
}

function MapController({ focusAction, disasterPos, teamPos }) {
  const map = useMap()

  useEffect(() => {
    if (!focusAction) return
    if (focusAction.type === 'disaster' && disasterPos) {
      map.flyTo(disasterPos, 13, { duration: 0.7 })
    } else if (focusAction.type === 'team' && teamPos) {
      map.flyTo(teamPos, 13, { duration: 0.7 })
    } else if (focusAction.type === 'fit') {
      if (disasterPos && teamPos) {
        map.fitBounds([disasterPos, teamPos], { padding: [50, 50] })
      } else if (disasterPos) {
        map.flyTo(disasterPos, 12, { duration: 0.7 })
      }
    }
  }, [focusAction, disasterPos, teamPos, map])

  return null
}

export default function TrackReport() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [reportIdInput, setReportIdInput] = useState(searchParams.get('report_id') || '')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [wsConnected, setWsConnected] = useState(false)
  const [focusAction, setFocusAction] = useState(null)
  const wsRef = useRef(null)

  const activeReportId = searchParams.get('report_id') || ''

  const fetchTrackData = async (rid) => {
    if (!rid) return
    setLoading(true)
    setError('')
    try {
      const resp = await api.get(
        `/api/public/reports/track?report_id=${encodeURIComponent(rid)}`
      )
      setData(resp.data)
      setFocusAction({ type: 'fit', ts: Date.now() })
    } catch (err) {
      setData(null)
      setError(err.response?.data?.detail || 'Report not found. Please check your Report ID.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (activeReportId) {
      fetchTrackData(activeReportId)
    }
  }, [activeReportId])

  const resolvedReportId = data?.report_id || ''

  useEffect(() => {
    if (!resolvedReportId) return
    let closedByEffect = false
    let retryTimer = null

    const connect = () => {
      const wsUrl = `${getWsBaseUrl()}/api/ws/track/${encodeURIComponent(resolvedReportId)}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => setWsConnected(true)
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data)
          if (msg.event === 'team_location' && msg.data) {
            setData((prev) => {
              if (!prev || !prev.assigned_team) return prev
              return {
                ...prev,
                assigned_team: {
                  ...prev.assigned_team,
                  current_latitude: msg.data.latitude,
                  current_longitude: msg.data.longitude,
                  last_location_update: msg.data.recorded_at,
                  location_stale: false,
                },
              }
            })
            fetchTrackData(resolvedReportId)
          } else if (msg.event === 'mission_status' || msg.event === 'report_status') {
            fetchTrackData(resolvedReportId)
          }
        } catch {
          // ignore
        }
      }
      ws.onclose = () => {
        setWsConnected(false)
        if (!closedByEffect) {
          retryTimer = setTimeout(connect, 5000)
        }
      }
    }

    connect()
    return () => {
      closedByEffect = true
      if (retryTimer) clearTimeout(retryTimer)
      if (wsRef.current) wsRef.current.close()
    }
  }, [resolvedReportId])

  const handleLookup = (e) => {
    e.preventDefault()
    if (!reportIdInput.trim()) return
    setSearchParams({ report_id: reportIdInput.trim() })
  }

  const disasterPos = data ? [data.latitude, data.longitude] : null
  const teamPos = data?.assigned_team?.current_latitude != null && data?.assigned_team?.current_longitude != null
    ? [data.assigned_team.current_latitude, data.assigned_team.current_longitude]
    : null

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-fade-up">
      {/* Lookup Bar */}
      <div className="aegis-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
              Track <span className="text-[#EE7022]">Rescue Report</span>
            </h1>
            <p className="text-xs font-medium text-[#5B1A03] mt-0.5">
              Enter your Report ID or number to monitor live rescue progress.
            </p>
          </div>
          {data && (
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                wsConnected
                  ? 'bg-[#FFC15C] border-[#EE7022] text-[#5B1A03]'
                  : 'bg-[#FFF4D2] border-[#FFC15C] text-[#5B1A03]'
              }`}>
                <Radio className="w-3.5 h-3.5 text-[#EE7022]" />
                {wsConnected ? 'Live Stream Connected' : 'Polling Mode'}
              </span>
              <button
                type="button"
                onClick={() => fetchTrackData(activeReportId)}
                className="btn-outline p-2"
                title="Refresh tracker"
                aria-label="Refresh tracker"
              >
                <RefreshCw className={`w-4 h-4 text-[#5B1A03] ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="text"
            value={reportIdInput}
            onChange={(e) => setReportIdInput(e.target.value)}
            placeholder="Enter Report ID (e.g. AEG-2026-000001 or 1)"
            className="sm:col-span-9 aegis-input"
            required
          />
          <button type="submit" disabled={loading} className="sm:col-span-3 btn-primary py-2.5 text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Track Report'}
          </button>
        </form>
      </div>

      {error && <Alert type="error" message={error} />}

      {data && (
        <>
          {/* Status Banner */}
          <div className="aegis-card p-5 border-l-4 border-l-[#EE7022] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-[#EE7022] text-sm">{data.report_id}</span>
                <StatusBadge status={data.status} />
              </div>
              <p className="text-base font-extrabold text-[#5B1A03]">{data.status_banner}</p>
              {data.status_reason && (
                <p className="text-xs font-medium text-[#5B1A03]">{data.status_reason}</p>
              )}
            </div>
            <div className="text-xs font-semibold text-[#5B1A03] aegis-surface-cream px-4 py-2.5">
              <p>Type: <strong className="text-[#EE7022]">{data.disaster_type}</strong></p>
              <p className="mt-0.5">Submitted: {new Date(data.created_at).toLocaleString()}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Map & Team Info */}
            <div className="xl:col-span-7 space-y-5">
              <div className="aegis-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-[#5B1A03] flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-[#EE7022]" />
                    Live Rescue Tracking Map
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFocusAction({ type: 'disaster', ts: Date.now() })}
                      className="btn-outline px-3 py-1.5 text-xs inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#EE7022]" /> Disaster
                    </button>
                    {teamPos && (
                      <button
                        type="button"
                        onClick={() => setFocusAction({ type: 'team', ts: Date.now() })}
                        className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                      >
                        <Crosshair className="w-3.5 h-3.5" /> Rescue Team
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFocusAction({ type: 'fit', ts: Date.now() })}
                      className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                    >
                      <Maximize2 className="w-3.5 h-3.5" /> Fit Route
                    </button>
                  </div>
                </div>

                {data.assigned_team?.location_stale && (
                  <Alert type="warning" message="Live location temporarily unavailable. Showing the last known location." />
                )}
                {data.assigned_team?.precision_restricted && (
                  <Alert type="info" message="Public location precision has been reduced by emergency command for operational safety." />
                )}

                <div className="h-80 rounded-xl overflow-hidden border border-[#FFC15C]">
                  <MapContainer center={disasterPos} zoom={11} style={{ height: '100%', width: '100%' }}>
                    <MapController focusAction={focusAction} disasterPos={disasterPos} teamPos={teamPos} />
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution="© OpenStreetMap contributors"
                    />
                    <Marker position={disasterPos} icon={DISASTER_PIN}>
                      <Popup>
                        <strong>Reported Disaster</strong><br />
                        {data.address || `${data.latitude.toFixed(4)}, ${data.longitude.toFixed(4)}`}
                      </Popup>
                    </Marker>
                    {teamPos && (
                      <Marker position={teamPos} icon={TEAM_PIN}>
                        <Popup>
                          <strong>{data.assigned_team.team_name}</strong><br />
                          Status: {data.assigned_team.mission_status}
                        </Popup>
                      </Marker>
                    )}
                    {data.assigned_team?.route_geometry && (
                      <Polyline
                        positions={data.assigned_team.route_geometry}
                        pathOptions={{ color: '#EE7022', weight: 4 }}
                      />
                    )}
                    {!data.assigned_team?.route_geometry && teamPos && (
                      <Polyline
                        positions={[teamPos, disasterPos]}
                        pathOptions={{ color: '#EE7022', weight: 3, dashArray: '6, 8' }}
                      />
                    )}
                  </MapContainer>
                </div>

                {/* Telemetry strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="aegis-surface-cream p-3">
                    <p className="font-bold text-[#EE7022]">Team → Your Location</p>
                    <p className="font-bold text-[#5B1A03] mt-0.5">
                      {teamPos
                        ? `${teamPos[0].toFixed(3)}, ${teamPos[1].toFixed(3)} → ${data.latitude.toFixed(3)}, ${data.longitude.toFixed(3)}`
                        : data.address || 'Pinned Site'}
                    </p>
                  </div>
                  <div className="aegis-surface-cream p-3">
                    <p className="font-bold text-[#EE7022]">
                      {data.assigned_team?.routing_mode === 'ROAD' ? 'Road Distance' : 'Distance to You'}
                    </p>
                    <p className="font-extrabold text-[#5B1A03] mt-0.5">
                      {data.assigned_team?.route_distance_km != null
                        ? `${data.assigned_team.route_distance_km} km`
                        : data.assigned_team?.straight_line_distance_km != null
                        ? `${data.assigned_team.straight_line_distance_km} km (direct)`
                        : '—'}
                    </p>
                  </div>
                  <div className="aegis-surface-cream p-3">
                    <p className="font-bold text-[#EE7022]">
                      {data.assigned_team?.routing_mode === 'ROAD' ? 'Arrival Time (Road)' : 'Estimated Duration'}
                    </p>
                    <p className="font-extrabold text-[#5B1A03] mt-0.5">
                      {data.assigned_team
                        ? formatDuration(data.assigned_team.eta_minutes)
                        : 'Awaiting team'}
                    </p>
                  </div>
                  <div className="aegis-surface-cream p-3">
                    <p className="font-bold text-[#EE7022]">Last GPS Update</p>
                    <p className="font-bold text-[#5B1A03] mt-0.5">
                      {data.assigned_team?.last_location_update
                        ? new Date(data.assigned_team.last_location_update).toLocaleTimeString()
                        : 'Assigned / Standby'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Public Rescue Team Card */}
              <div className="aegis-card p-5 space-y-4">
                <h3 className="text-base font-extrabold text-[#5B1A03] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#EE7022]" />
                  Assigned Rescue Team & Contact Details
                </h3>
                {!data.assigned_team ? (
                  <p className="text-sm font-medium text-[#5B1A03]">
                    Your report is being reviewed. A rescue team has not yet been assigned.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Team Name</p>
                        <p className="font-extrabold text-[#5B1A03] mt-0.5">{data.assigned_team.team_name}</p>
                      </div>
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Team Code</p>
                        <p className="font-extrabold text-[#5B1A03] mt-0.5">{data.assigned_team.team_code}</p>
                      </div>
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Team Leader</p>
                        <p className="font-bold text-[#5B1A03] mt-0.5">{data.assigned_team.leader_name || 'Assigned Lead'}</p>
                      </div>
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Team Strength & Type</p>
                        <p className="font-bold text-[#5B1A03] mt-0.5">
                          {data.assigned_team.team_strength} responders · {data.assigned_team.team_type.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Vehicle Type</p>
                        <p className="font-bold text-[#5B1A03] mt-0.5">{data.assigned_team.vehicle_type || 'Rescue Unit'}</p>
                      </div>
                      <div className="aegis-surface-cream p-3">
                        <p className="font-bold text-[#EE7022]">Mission Status</p>
                        <p className="font-extrabold text-[#5B1A03] mt-0.5">{data.assigned_team.mission_status.replace(/_/g, ' ')}</p>
                      </div>
                    </div>

                    {/* Phone Numbers Section */}
                    <div className="bg-[#FFF4D2] border border-[#FFC15C] rounded-xl p-4 space-y-2.5 text-xs">
                      <p className="font-extrabold uppercase tracking-wider text-[#5B1A03] flex items-center gap-1.5">
                        <Phone className="w-4 h-4 text-[#EE7022]" /> Emergency Rescue Phone Numbers
                      </p>
                      <div className="flex flex-wrap gap-2.5">
                        {data.assigned_team.contact_phone && (
                          <a
                            href={`tel:${data.assigned_team.contact_phone}`}
                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#EE7022] text-[#FFFFFF] font-extrabold hover:bg-[#FFC15C] hover:text-[#5B1A03] transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            Team Dispatch: {data.assigned_team.contact_phone}
                          </a>
                        )}
                        {(data.assigned_team.member_contacts || []).map((mc, i) => (
                          <a
                            key={i}
                            href={`tel:${mc.phone}`}
                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] border border-[#FFC15C] text-[#5B1A03] font-bold hover:border-[#EE7022] transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5 text-[#EE7022]" />
                            {mc.name} ({mc.role}): <span className="text-[#EE7022] font-extrabold">{mc.phone}</span>
                          </a>
                        ))}
                        {!data.assigned_team.contact_phone && !(data.assigned_team.member_contacts || []).length && (
                          <span className="font-semibold text-[#5B1A03]">
                            Unified Emergency Helpline: 112 · Disaster Control: 1078
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Public Mission Timeline */}
            <div className="xl:col-span-5 aegis-card p-6">
              <h2 className="text-base font-extrabold text-[#5B1A03] flex items-center gap-2 mb-5">
                <Clock className="w-4 h-4 text-[#EE7022]" />
                Mission Progress Timeline
              </h2>
              <div className="aegis-surface-cream p-4 space-y-4">
                {data.timeline.map((stage, i) => {
                  const isDone = stage.state === 'completed'
                  const isCurr = stage.state === 'current'
                  const isAlt = stage.state === 'alternative'
                  return (
                    <div key={stage.key} className="flex items-start gap-3.5">
                      <div className="flex flex-col items-center">
                        {isDone ? (
                          <div className="w-6 h-6 rounded-full bg-[#FFC15C] border border-[#EE7022] flex items-center justify-center flex-shrink-0">
                            <CheckCircle2 className="w-4 h-4 text-[#5B1A03]" />
                          </div>
                        ) : isCurr ? (
                          <div className="w-6 h-6 rounded-full bg-[#EE7022] border border-[#FFC15C] flex items-center justify-center flex-shrink-0">
                            <span className="w-2 h-2 rounded-full bg-[#FFFFFF]" />
                          </div>
                        ) : isAlt ? (
                          <div className="w-6 h-6 rounded-full bg-[#EE7022] flex items-center justify-center flex-shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#FFFFFF]" />
                          </div>
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-[#FFFFFF] border border-[#FFC15C] flex items-center justify-center flex-shrink-0">
                            <Circle className="w-3.5 h-3.5 text-[#FFC15C]" />
                          </div>
                        )}
                        {i < data.timeline.length - 1 && (
                          <div className={`w-0.5 h-6 mt-1 ${isDone ? 'bg-[#EE7022]' : 'bg-[#FFC15C]'}`} />
                        )}
                      </div>
                      <div className="flex-1 pb-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className={`text-sm font-bold ${isCurr || isAlt ? 'text-[#EE7022]' : 'text-[#5B1A03]'}`}>
                            {stage.label}
                          </p>
                          <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                            isCurr
                              ? 'bg-[#EE7022] text-[#FFFFFF] border-[#EE7022]'
                              : isDone
                              ? 'bg-[#FFC15C] text-[#5B1A03] border-[#EE7022]'
                              : 'bg-[#FFFFFF] text-[#5B1A03] border-[#FFC15C]'
                          }`}>
                            {stage.state}
                          </span>
                        </div>
                        {stage.timestamp && (
                          <p className="text-xs text-[#5B1A03] mt-0.5">
                            {new Date(stage.timestamp).toLocaleString()}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
