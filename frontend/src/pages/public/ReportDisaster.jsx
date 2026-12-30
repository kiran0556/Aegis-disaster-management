import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AlertTriangle, MapPin, Crosshair, CheckCircle2, Copy, Check,
  Upload, Loader2, Navigation, ArrowRight, ShieldAlert,
} from 'lucide-react'
import api from '../../services/api'
import { Alert } from '../../components/UI'

const DISASTER_OPTIONS = [
  { value: 'EARTHQUAKE', label: 'Earthquake', icon: '🌍' },
  { value: 'FLOOD', label: 'Flood', icon: '🌊' },
  { value: 'FIRE', label: 'Fire', icon: '🔥' },
  { value: 'CYCLONE', label: 'Cyclone', icon: '🌀' },
  { value: 'LANDSLIDE', label: 'Landslide', icon: '⛰️' },
  { value: 'BUILDING_COLLAPSE', label: 'Building Collapse', icon: '🏚️' },
  { value: 'ROAD_ACCIDENT', label: 'Road Accident', icon: '🚑' },
  { value: 'INDUSTRIAL_ACCIDENT', label: 'Industrial Accident', icon: '🏭' },
  { value: 'OTHER', label: 'Other Emergency', icon: '⚠️' },
]

const PIN_ICON = L.divIcon({
  html: `<div style="width:24px;height:24px;border-radius:9999px;background:#EE7022;border:3px solid #FFFFFF;box-shadow:0 0 0 2px #FFC15C;"></div>`,
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

function LocationSelector({ position, onSelect }) {
  const map = useMap()

  useEffect(() => {
    if (position) {
      map.flyTo([position.lat, position.lon], Math.max(map.getZoom(), 13), { duration: 0.7 })
    }
  }, [position, map])

  useMapEvents({
    click(e) {
      onSelect(e.latlng.lat, e.latlng.lng)
    },
  })

  if (!position) return null
  return (
    <Marker
      position={[position.lat, position.lon]}
      icon={PIN_ICON}
      draggable
      eventHandlers={{
        dragend(e) {
          const { lat, lng } = e.target.getLatLng()
          onSelect(lat, lng)
        },
      }}
    />
  )
}

export default function ReportDisaster() {
  const [form, setForm] = useState({
    disaster_type: 'FLOOD',
    description: '',
    reported_severity: 7,
    affected_people: '',
    injured_people: '',
    reporter_name: '',
    reporter_contact: '',
    additional_info: '',
    address: '',
  })
  const [coords, setCoords] = useState(null)
  const [locationConfirmed, setLocationConfirmed] = useState(false)
  const [locating, setLocating] = useState(false)
  const [geoMessage, setGeoMessage] = useState('')
  const [images, setImages] = useState([])
  const [previews, setPreviews] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    return () => {
      previews.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [previews])

  const handleSelectPoint = async (lat, lon) => {
    setCoords({ lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) })
    setLocationConfirmed(false)
    setGeoMessage('Location pin updated — confirm location below before submitting.')
    try {
      const resp = await api.get(`/api/public/geocode/reverse?lat=${lat}&lon=${lon}`)
      if (resp.data?.address) {
        setForm((prev) => ({ ...prev, address: resp.data.address }))
      }
    } catch {
      // Keep coordinates even if reverse geocode is unavailable
    }
  }

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Browser geolocation is unavailable. Please click on the map to set the location manually.')
      return
    }
    setLocating(true)
    setGeoMessage('')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await handleSelectPoint(pos.coords.latitude, pos.coords.longitude)
        setLocating(false)
      },
      () => {
        setLocating(false)
        setGeoMessage('Location permission denied or unavailable. Click anywhere on the map to mark the disaster location manually.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleFileChange = (e) => {
    previews.forEach((url) => URL.revokeObjectURL(url))
    const files = Array.from(e.target.files || []).slice(0, 4)
    setImages(files)
    setPreviews(files.map((f) => URL.createObjectURL(f)))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!coords) {
      setError('Please detect or click a disaster location on the map.')
      return
    }
    if (!locationConfirmed) {
      setError('Please confirm the selected disaster location on the map before submitting.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        disaster_type: form.disaster_type,
        description: form.description,
        latitude: coords.lat,
        longitude: coords.lon,
        address: form.address || undefined,
        reported_severity: parseFloat(form.reported_severity),
        affected_people: form.affected_people ? parseInt(form.affected_people, 10) : undefined,
        injured_people: form.injured_people ? parseInt(form.injured_people, 10) : undefined,
        reporter_name: form.reporter_name || undefined,
        reporter_contact: form.reporter_contact || undefined,
        additional_info: form.additional_info || undefined,
      }
      const resp = await api.post('/api/public/reports', payload)
      const created = resp.data

      if (images.length > 0) {
        for (const file of images) {
          const fd = new FormData()
          fd.append('file', file)
          await api.post(
            `/api/public/reports/${created.report_id}/attachments?token=${encodeURIComponent(created.tracking_token)}`,
            fd,
            { headers: { 'Content-Type': 'multipart/form-data' } }
          ).catch(() => {})
        }
      }

      setSubmitted(created)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to submit disaster report. Please check your input.')
    } finally {
      setSubmitting(false)
    }
  }

  if (submitted) {
    const fullTrackingUrl = `${window.location.origin}${submitted.tracking_url}`
    const copyLink = () => {
      navigator.clipboard?.writeText(fullTrackingUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }

    return (
      <div className="max-w-2xl mx-auto px-4 py-12 animate-modal-in">
        <div className="aegis-card p-7 sm:p-9 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FFC15C] border border-[#EE7022] flex items-center justify-center flex-shrink-0">
              <CheckCircle2 className="w-7 h-7 text-[#5B1A03]" />
            </div>
            <div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-[#EE7022]">
                Status: Report Submitted
              </span>
              <h1 className="text-2xl font-extrabold text-[#5B1A03] mt-0.5">
                {submitted.report_id}
              </h1>
            </div>
          </div>

          <Alert type="info" message={submitted.message} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="aegis-surface-cream p-4">
              <p className="text-xs font-bold text-[#EE7022]">Disaster Type</p>
              <p className="font-bold text-[#5B1A03] mt-0.5">{submitted.disaster_type}</p>
            </div>
            <div className="aegis-surface-cream p-4">
              <p className="text-xs font-bold text-[#EE7022]">Current Status</p>
              <p className="font-bold text-[#5B1A03] mt-0.5">Report Submitted (Awaiting Review)</p>
            </div>
            <div className="aegis-surface-cream p-4 sm:col-span-2">
              <p className="text-xs font-bold text-[#EE7022]">Reported Location</p>
              <p className="font-bold text-[#5B1A03] mt-0.5">{submitted.address || `${submitted.latitude}, ${submitted.longitude}`}</p>
              <p className="text-xs text-[#5B1A03] mt-1">
                {submitted.latitude.toFixed(5)}, {submitted.longitude.toFixed(5)} · Submitted {new Date(submitted.created_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="aegis-surface-cream p-5 space-y-3 border border-[#EE7022]">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#5B1A03]">
              Direct Tracking Link (Reference #{submitted.id} · {submitted.report_id})
            </p>
            <p className="text-xs text-[#5B1A03] break-all bg-[#FFFFFF] p-3 rounded-xl border border-[#FFC15C]">
              {fullTrackingUrl}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={copyLink}
                className="btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied!' : 'Copy Tracking Link'}
              </button>
              <Link
                to={submitted.tracking_url}
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs"
              >
                <Navigation className="w-4 h-4" />
                Track Report
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-fade-up">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B1A03] bg-[#FFC15C] border border-[#EE7022] px-3 py-1 rounded-full mb-2">
          <ShieldAlert className="w-3.5 h-3.5 text-[#5B1A03]" />
          Public Emergency Intake · No Login Required
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#5B1A03] tracking-tight">
          Report a <span className="text-[#EE7022]">Disaster</span>
        </h1>
        <p className="text-[#5B1A03] text-sm mt-1">
          Complete the emergency details below and confirm the disaster pin on the map.
        </p>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left column: Incident Information */}
        <div className="lg:col-span-6 aegis-card p-6 space-y-5">
          <div className="border-b border-[#FFC15C] pb-3">
            <h2 className="text-base font-extrabold text-[#5B1A03]">1. Incident Information</h2>
            <p className="text-xs text-[#EE7022] font-medium">Required emergency details</p>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] block mb-2">
              Disaster Type *
            </label>
            <div className="grid grid-cols-3 gap-2">
              {DISASTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm({ ...form, disaster_type: opt.value })}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    form.disaster_type === opt.value
                      ? 'bg-[#EE7022] border-[#EE7022] text-[#FFFFFF]'
                      : 'bg-[#FFF4D2] border-[#FFC15C] text-[#5B1A03] hover:border-[#EE7022]'
                  }`}
                >
                  <span className="text-base">{opt.icon}</span>
                  <p className="text-xs font-bold mt-1 leading-tight">{opt.label}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03]">
                Severity Level (1–10) *
              </label>
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFC15C] text-[#5B1A03] text-xs font-extrabold">
                {form.reported_severity} / 10
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              step="0.5"
              value={form.reported_severity}
              onChange={(e) => setForm({ ...form, reported_severity: e.target.value })}
              className="w-full accent-[#EE7022] cursor-pointer"
            />
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#5B1A03] block mb-1.5">
              Disaster Description *
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe what happened, hazards (trapped people, rising water, fire, blocked roads)..."
              className="aegis-textarea"
            />
          </div>

          <div className="border-t border-[#FFC15C] pt-4 space-y-4">
            <h3 className="text-sm font-extrabold text-[#5B1A03]">2. Impact & Optional Contact</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">Affected People</label>
                <input
                  type="number"
                  min="0"
                  value={form.affected_people}
                  onChange={(e) => setForm({ ...form, affected_people: e.target.value })}
                  placeholder="Optional"
                  className="aegis-input"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">Injured People</label>
                <input
                  type="number"
                  min="0"
                  value={form.injured_people}
                  onChange={(e) => setForm({ ...form, injured_people: e.target.value })}
                  placeholder="Optional"
                  className="aegis-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">Reporter Name</label>
                <input
                  type="text"
                  value={form.reporter_name}
                  onChange={(e) => setForm({ ...form, reporter_name: e.target.value })}
                  placeholder="Optional"
                  className="aegis-input"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">Contact Number</label>
                <input
                  type="text"
                  value={form.reporter_contact}
                  onChange={(e) => setForm({ ...form, reporter_contact: e.target.value })}
                  placeholder="Optional (kept private)"
                  className="aegis-input"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">Additional Information</label>
              <input
                type="text"
                value={form.additional_info}
                onChange={(e) => setForm({ ...form, additional_info: e.target.value })}
                placeholder="Landmarks, access routes, vulnerable individuals..."
                className="aegis-input"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#5B1A03] block mb-1.5">
                Images (Optional · Max 4 JPG/PNG/WEBP)
              </label>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-[#FFC15C] rounded-xl py-3.5 px-4 bg-[#FFF4D2] hover:border-[#EE7022] cursor-pointer text-xs font-bold text-[#5B1A03]">
                <Upload className="w-4 h-4 text-[#EE7022]" />
                <span>{images.length > 0 ? `${images.length} image(s) selected` : 'Select disaster photos (optional)'}</span>
                <input type="file" accept=".jpg,.jpeg,.png,.webp" multiple onChange={handleFileChange} className="hidden" />
              </label>
              {previews.length > 0 && (
                <div className="grid grid-cols-4 gap-2 mt-2">
                  {previews.map((src, i) => (
                    <img key={i} src={src} alt={`Upload preview ${i + 1}`} className="w-full h-16 object-cover rounded-lg border border-[#FFC15C]" />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Location detection & map confirmation */}
        <div className="lg:col-span-6 aegis-card p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFC15C] pb-3">
            <div>
              <h2 className="text-base font-extrabold text-[#5B1A03] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#EE7022]" />
                3. Disaster Location *
              </h2>
              <p className="text-xs text-[#5B1A03]">
                Detect via GPS or click/drag the marker on the map.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs"
            >
              {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
              Use My Current Location
            </button>
          </div>

          {geoMessage && (
            <p className="text-xs font-semibold text-[#5B1A03] bg-[#FFF4D2] border border-[#FFC15C] rounded-xl px-3.5 py-2.5">
              {geoMessage}
            </p>
          )}

          <div className="h-72 rounded-xl overflow-hidden border border-[#FFC15C]">
            <MapContainer center={[20.5937, 78.9629]} zoom={5} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="© OpenStreetMap contributors"
              />
              <LocationSelector position={coords} onSelect={handleSelectPoint} />
            </MapContainer>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#5B1A03] block mb-1">Latitude</label>
              <input
                type="number"
                step="0.000001"
                value={coords?.lat ?? ''}
                onChange={(e) => {
                  const lat = parseFloat(e.target.value)
                  if (!Number.isNaN(lat)) setCoords((c) => ({ lat, lon: c?.lon ?? 78.0 }))
                }}
                placeholder="Click map or enter"
                className="aegis-input"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#5B1A03] block mb-1">Longitude</label>
              <input
                type="number"
                step="0.000001"
                value={coords?.lon ?? ''}
                onChange={(e) => {
                  const lon = parseFloat(e.target.value)
                  if (!Number.isNaN(lon)) setCoords((c) => ({ lat: c?.lat ?? 20.0, lon }))
                }}
                placeholder="Click map or enter"
                className="aegis-input"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#5B1A03] block mb-1">
              Address / Landmark
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Auto-filled via reverse geocoding or enter manually"
              className="aegis-input"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FFF4D2] border border-[#FFC15C] cursor-pointer">
            <input
              type="checkbox"
              checked={locationConfirmed}
              onChange={(e) => setLocationConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#EE7022]"
            />
            <span className="text-xs font-bold text-[#5B1A03]">
              I confirm that the pinned map location accurately marks the disaster site.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full py-3.5 text-sm flex items-center justify-center gap-2 mt-auto"
          >
            {submitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Submitting Report...</>
            ) : (
              <><AlertTriangle className="w-4 h-4" /> Submit Report</>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
