/**
 * Disasters management page.
 * List, create, delete disasters and trigger zone generation or USGS ingestion.
 */
import { useEffect, useState } from 'react'
import {
  AlertTriangle, Plus, Trash2, RefreshCw, Zap,
  MapPin, Loader2,
} from 'lucide-react'
import { DataSourceBadge, Spinner, EmptyState, Alert, Modal, ConfirmDialog, StatusBadge } from '../components/UI'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth.jsx'

const DISASTER_TYPES = [
  'EARTHQUAKE', 'FLOOD', 'FIRE', 'CYCLONE', 'LANDSLIDE',
  'BUILDING_COLLAPSE', 'ROAD_ACCIDENT', 'INDUSTRIAL_ACCIDENT', 'OTHER',
]
const STATUS_OPTIONS = ['ACTIVE', 'MONITORING', 'RESOLVED']

const TYPE_ICONS = {
  EARTHQUAKE: '🌍',
  FLOOD: '🌊',
  FIRE: '🔥',
  CYCLONE: '🌀',
  LANDSLIDE: '⛰️',
  BUILDING_COLLAPSE: '🏚️',
  ROAD_ACCIDENT: '🚑',
  INDUSTRIAL_ACCIDENT: '🏭',
  OTHER: '⚠️',
}

function CreateDisasterModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '', disaster_type: 'EARTHQUAKE', severity: 7.0,
    latitude: 20.0, longitude: 78.0, affected_radius_km: 50.0,
    description: '', status: 'ACTIVE',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await api.post('/api/disasters', {
        ...form,
        severity: parseFloat(form.severity),
        latitude: parseFloat(form.latitude),
        longitude: parseFloat(form.longitude),
        affected_radius_km: parseFloat(form.affected_radius_km),
      })
      onCreated()
      onClose()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create disaster')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title="Create Disaster Event" subtitle="Register a new incident for GIS impact assessment" onClose={onClose}>
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Event Name *</label>
          <input className="aegis-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Kerala Floods 2024" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Disaster Type</label>
            <select className="aegis-select" value={form.disaster_type} onChange={e => setForm({ ...form, disaster_type: e.target.value })}>
              {DISASTER_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Severity (1–10)</label>
            <input className="aegis-input" type="number" min="1" max="10" step="0.1" value={form.severity} onChange={e => setForm({ ...form, severity: e.target.value })} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Latitude</label>
            <input className="aegis-input" type="number" step="0.0001" value={form.latitude} onChange={e => setForm({ ...form, latitude: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Longitude</label>
            <input className="aegis-input" type="number" step="0.0001" value={form.longitude} onChange={e => setForm({ ...form, longitude: e.target.value })} />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Affected Radius (km)</label>
          <input className="aegis-input" type="number" min="1" value={form.affected_radius_km} onChange={e => setForm({ ...form, affected_radius_km: e.target.value })} />
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] mb-1.5 block">Description</label>
          <textarea className="aegis-textarea" rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Brief description of the disaster event" />
        </div>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5 text-sm">Cancel</button>
          <button type="submit" disabled={loading} className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2">
            {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Creating...</> : 'Create Disaster'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function Disasters() {
  const { user } = useAuth()
  const [disasters, setDisasters] = useState([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [generatingZones, setGeneratingZones] = useState(null)
  const [ingesting, setIngesting] = useState(false)
  const [message, setMessage] = useState(null)
  const [filterStatus, setFilterStatus] = useState('')
  const [refreshTick, setRefreshTick] = useState(0)

  const canEdit = ['ADMIN', 'COORDINATOR'].includes(user?.role)
  const canDelete = user?.role === 'ADMIN'

  useEffect(() => {
    let active = true
    const params = filterStatus ? `?status=${filterStatus}` : ''
    api.get(`/api/disasters${params}`)
      .then((resp) => {
        if (active) setDisasters(resp.data)
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [filterStatus, refreshTick])

  const triggerReload = () => {
    setLoading(true)
    setRefreshTick((t) => t + 1)
  }

  const handleGenerateZones = async (disasterId) => {
    setGeneratingZones(disasterId)
    setMessage(null)
    try {
      const resp = await api.post(`/api/disasters/${disasterId}/generate-zones`)
      setMessage({ type: 'success', text: resp.data.message })
      triggerReload()
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.detail || 'Zone generation failed' })
    } finally {
      setGeneratingZones(null)
    }
  }

  const handleIngest = async () => {
    setIngesting(true)
    setMessage(null)
    try {
      const resp = await api.post('/api/disasters/1/ingest', { source: 'USGS' })
      setMessage({ type: 'success', text: `Ingestion complete — ${resp.data.created} events added (${resp.data.data_source_type})` })
      triggerReload()
    } catch {
      setMessage({ type: 'error', text: 'Ingestion failed. Using demo data.' })
    } finally {
      setIngesting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/disasters/${deleteTarget.id}`)
      setDisasters((prev) => prev.filter((d) => d.id !== deleteTarget.id))
      setDeleteTarget(null)
      setMessage({ type: 'success', text: 'Disaster deleted.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.detail || 'Delete failed' })
      setDeleteTarget(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 animate-fade-up">
        <div>
          <h1 className="text-2xl font-extrabold text-[#5B1A03] tracking-tight">
            Disaster <span className="text-[#EE7022]">Events</span>
          </h1>
          <p className="text-[#5B1A03] text-sm font-medium mt-0.5">{disasters.length} events registered</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleIngest}
            disabled={ingesting}
            className="btn-secondary flex items-center gap-2 px-4 py-2 text-xs"
          >
            {ingesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Fetch from USGS
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="btn-primary flex items-center gap-2 px-4 py-2 text-xs"
            >
              <Plus className="w-4 h-4" />
              New Disaster
            </button>
          )}
        </div>
      </div>

      {message && <Alert type={message.type} message={message.text} onClose={() => setMessage(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {['', ...STATUS_OPTIONS].map((s) => (
          <button
            key={s || 'all'}
            type="button"
            onClick={() => { setLoading(true); setFilterStatus(s) }}
            className={`px-4 py-2 text-xs font-bold cursor-pointer ${
              filterStatus === s ? 'btn-primary' : 'btn-outline'
            }`}
          >
            {s || 'All Events'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" /></div>
      ) : disasters.length === 0 ? (
        <div className="aegis-card"><EmptyState icon={AlertTriangle} message="No disasters found" sub="Create a new disaster event or fetch from USGS" /></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {disasters.map((d, idx) => {
            const severityPct = Math.min(100, (d.severity / 10) * 100)
            return (
              <div
                key={d.id}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="aegis-card aegis-card-hover p-5 animate-fade-up"
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#FFF4D2] border border-[#FFC15C] flex items-center justify-center text-xl flex-shrink-0">
                      {TYPE_ICONS[d.disaster_type] || '⚠️'}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-extrabold text-[#5B1A03] truncate">{d.name}</h3>
                      <p className="text-xs font-medium text-[#EE7022] mt-0.5">{d.disaster_type} · {d.source}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <DataSourceBadge type={d.data_source_type} />
                    <StatusBadge status={d.status} />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-3">
                  <div className="aegis-surface-cream p-2.5">
                    <p className="text-[11px] font-bold text-[#EE7022]">Severity</p>
                    <p className="text-sm font-extrabold text-[#5B1A03] mt-0.5">{d.severity}/10</p>
                    <div className="w-full h-1.5 bg-[#FFFFFF] border border-[#FFC15C] rounded-full mt-1.5 overflow-hidden">
                      <div className="h-full rounded-full bg-[#EE7022]" style={{ width: `${severityPct}%` }} />
                    </div>
                  </div>
                  <div className="aegis-surface-cream p-2.5">
                    <p className="text-[11px] font-bold text-[#EE7022]">Radius</p>
                    <p className="text-sm font-extrabold text-[#5B1A03] mt-0.5">{d.affected_radius_km} km</p>
                  </div>
                  <div className="aegis-surface-cream p-2.5">
                    <p className="text-[11px] font-bold text-[#EE7022]">Zones</p>
                    <p className="text-sm font-extrabold text-[#5B1A03] mt-0.5">{d.zone_count || 0}</p>
                  </div>
                </div>

                {d.description && (
                  <p className="text-xs text-[#5B1A03] mb-4 line-clamp-2">{d.description}</p>
                )}

                <div className="flex items-center gap-3 pt-3 border-t border-[#FFC15C]">
                  <button
                    type="button"
                    onClick={() => handleGenerateZones(d.id)}
                    disabled={!canEdit || generatingZones === d.id}
                    className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    {generatingZones === d.id ? (
                      <><Loader2 className="w-3.5 h-3.5 animate-spin" />Generating...</>
                    ) : (
                      <><Zap className="w-3.5 h-3.5" />Generate Zones</>
                    )}
                  </button>
                  <div className="flex items-center gap-1 text-xs font-semibold text-[#5B1A03]">
                    <MapPin className="w-3.5 h-3.5 text-[#EE7022]" />
                    {d.latitude.toFixed(4)}, {d.longitude.toFixed(4)}
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(d)}
                      className="ml-auto p-1.5 rounded-lg border border-[#FFC15C] text-[#5B1A03] hover:bg-[#EE7022] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                      aria-label="Delete disaster"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showCreate && (
        <CreateDisasterModal onClose={() => setShowCreate(false)} onCreated={triggerReload} />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Disaster Event"
          message={`Delete "${deleteTarget.name}" and all of its generated impact zones?`}
          confirmLabel="Delete"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
