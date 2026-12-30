/**
 * Interactive Leaflet map component.
 * Displays disaster epicenters, zone polygons, and depot markers using the approved palette
 * for all controls, markers, overlays, and telemetry panels.
 */
import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, Polygon, Marker, Popup, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import api from '../../services/api'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const TILE_LAYERS = {
  street: {
    label: 'Street',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap contributors',
  },
  light: {
    label: 'Clean Map',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '© OpenStreetMap © CARTO',
  },
  terrain: {
    label: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap © OpenTopoMap',
  },
}

const PRIORITY_COLORS = {
  CRITICAL: { fill: '#EE7022', stroke: '#EE7022' },
  HIGH:     { fill: '#FFC15C', stroke: '#EE7022' },
  MEDIUM:   { fill: '#FFF4D2', stroke: '#FFC15C' },
  LOW:      { fill: '#FFFFFF', stroke: '#FFC15C' },
}

const DEPOT_ICONS = {
  WAREHOUSE:   { border: '#FFC15C', symbol: '🏭' },
  HOSPITAL:    { border: '#EE7022', symbol: '🏥' },
  SHELTER:     { border: '#FFC15C', symbol: '⛺' },
  RELIEF_CAMP: { border: '#EE7022', symbol: '🏕️' },
}

function createDepotIcon(type) {
  const info = DEPOT_ICONS[type] || DEPOT_ICONS.WAREHOUSE
  return L.divIcon({
    html: `<div style="
      background: #FFFFFF;
      border: 2px solid ${info.border};
      box-shadow: 0 2px 6px #FFC15C;
      border-radius: 50%;
      width: 34px; height: 34px;
      display: flex; align-items: center; justify-content: center;
      font-size: 15px;
    ">${info.symbol}</div>`,
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })
}

function createEpicenterIcon() {
  return L.divIcon({
    html: `<div class="epicenter-marker"><div class="ring"></div><div class="core"></div></div>`,
    className: '',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

function MapViewController({ center, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (center && center.length === 2) {
      map.flyTo(center, zoom, { duration: 0.9 })
    }
  }, [center, zoom, map])
  return null
}

export default function DisasterMap({ disasterId, height = '500px' }) {
  const [zones, setZones] = useState([])
  const [depots, setDepots] = useState([])
  const [disasters, setDisasters] = useState([])
  const [selectedZone, setSelectedZone] = useState(null)
  const [center, setCenter] = useState([20.5937, 78.9629])
  const [zoom, setZoom] = useState(6)
  const [tileMode, setTileMode] = useState('street')

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [zoneResp, depotResp, disasterResp] = await Promise.all([
          api.get('/api/zones/geojson' + (disasterId ? `?disaster_id=${disasterId}` : '')),
          api.get('/api/depots'),
          api.get('/api/disasters?status=ACTIVE'),
        ])
        const fetchedZones = zoneResp.data.features || []
        const fetchedDisasters = disasterResp.data || []
        setZones(fetchedZones)
        setDepots(depotResp.data || [])
        setDisasters(fetchedDisasters)

        if (disasterId && fetchedZones.length > 0) {
          const first = fetchedZones[0].properties
          setCenter([first.centroid_lat, first.centroid_lon])
          setZoom(9)
        } else if (fetchedDisasters.length > 0) {
          const d = fetchedDisasters[0]
          setCenter([d.latitude, d.longitude])
          setZoom(7)
        }
      } catch (err) {
        console.error('Map data fetch error:', err)
      }
    }
    fetchData()
  }, [disasterId])

  const getZonePolygon = (feature) => {
    const coords = feature.geometry.coordinates[0]
    return coords.map(([lon, lat]) => [lat, lon])
  }

  const activeTile = TILE_LAYERS[tileMode] || TILE_LAYERS.street

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#FFC15C]" style={{ height }}>
      {/* Floating Map Layer Switcher */}
      <div className="absolute top-3 right-3 z-[1000] flex items-center gap-1 p-1 rounded-xl bg-[#FFFFFF] border border-[#FFC15C]">
        {Object.entries(TILE_LAYERS).map(([key, layer]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTileMode(key)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tileMode === key
                ? 'bg-[#EE7022] text-[#FFFFFF]'
                : 'text-[#5B1A03] hover:bg-[#FFF4D2]'
            }`}
          >
            {layer.label}
          </button>
        ))}
      </div>

      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }}>
        <MapViewController center={center} zoom={zoom} />
        <TileLayer url={activeTile.url} attribution={activeTile.attribution} />

        {/* Disaster epicentre markers */}
        {disasters.map((d) => (
          <Marker
            key={`disaster-${d.id}`}
            position={[d.latitude, d.longitude]}
            icon={createEpicenterIcon()}
          >
            <Tooltip permanent={false} direction="top">
              <div className="text-xs">
                <strong>{d.name}</strong><br />
                Type: {d.disaster_type || d.type} · Severity: {d.severity}/10
              </div>
            </Tooltip>
            <Popup>
              <div style={{ minWidth: 200 }}>
                <h3 style={{ fontWeight: 'bold', marginBottom: 4 }}>{d.name}</h3>
                <p style={{ margin: '2px 0' }}>Type: {d.disaster_type || d.type}</p>
                <p style={{ margin: '2px 0' }}>Severity: {d.severity}/10</p>
                <p style={{ margin: '2px 0' }}>Status: {d.status}</p>
                <p style={{ fontSize: 11, marginTop: 4 }}>Source: {d.data_source_type}</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Zone polygons */}
        {zones.map((feature) => {
          const props = feature.properties
          const colors = PRIORITY_COLORS[props.priority] || PRIORITY_COLORS.LOW
          const isSelected = selectedZone?.id === props.id
          return (
            <Polygon
              key={`zone-${props.id}`}
              positions={getZonePolygon(feature)}
              pathOptions={{
                fillColor: colors.fill,
                fillOpacity: isSelected ? 0.75 : 0.45,
                color: isSelected ? '#5B1A03' : colors.stroke,
                weight: isSelected ? 3 : 1.5,
              }}
              eventHandlers={{
                click: () => setSelectedZone(props),
              }}
            >
              <Tooltip sticky>
                <div style={{ fontSize: 11 }}>
                  <strong>{props.zone_code}</strong> — {props.priority}<br />
                  Population: {props.population?.toLocaleString()}<br />
                  Impact Score: {props.impact_score?.toFixed(1)}
                </div>
              </Tooltip>
            </Polygon>
          )
        })}

        {/* Depot markers */}
        {depots.map((depot) => (
          <Marker
            key={`depot-${depot.id}`}
            position={[depot.latitude, depot.longitude]}
            icon={createDepotIcon(depot.depot_type)}
          >
            <Popup>
              <div style={{ minWidth: 180 }}>
                <h3 style={{ fontWeight: 'bold', marginBottom: 4 }}>{depot.name}</h3>
                <p style={{ margin: '2px 0' }}>Type: {depot.depot_type.replace('_', ' ')}</p>
                <p style={{ margin: '2px 0' }}>Capacity: {depot.capacity?.toLocaleString()}</p>
                {depot.address && <p style={{ fontSize: 11, marginTop: 4 }}>{depot.address}</p>}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {/* Selected zone telemetry panel */}
      {selectedZone && (
        <div className="absolute bottom-4 left-4 z-[1000] aegis-card border border-[#FFC15C] p-4 w-72 animate-modal-in">
          <div className="flex items-start justify-between mb-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#EE7022]">Zone Telemetry</p>
              <h3 className="text-sm font-extrabold text-[#5B1A03]">{selectedZone.zone_code}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedZone(null)}
              className="w-6 h-6 rounded-lg bg-[#FFF4D2] border border-[#FFC15C] text-[#5B1A03] flex items-center justify-center text-sm font-bold cursor-pointer"
              aria-label="Close zone panel"
            >
              ×
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['Priority', selectedZone.priority],
              ['Impact Score', selectedZone.impact_score?.toFixed(1)],
              ['Population', selectedZone.population?.toLocaleString()],
              ['Damage', `${selectedZone.damage_pct?.toFixed(1)}%`],
              ['Severity', selectedZone.disaster_severity?.toFixed(1)],
              ['Vulnerability', selectedZone.vulnerability_score?.toFixed(1)],
              ['Children', selectedZone.children_count?.toLocaleString()],
              ['Elderly', selectedZone.elderly_count?.toLocaleString()],
            ].map(([label, val]) => (
              <div key={label} className="aegis-surface-cream px-2.5 py-1.5">
                <p className="text-[10px] font-bold text-[#EE7022]">{label}</p>
                <p className="text-xs font-extrabold text-[#5B1A03]">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
