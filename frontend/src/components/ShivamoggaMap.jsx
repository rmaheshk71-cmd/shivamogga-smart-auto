import React from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMapEvents,
} from 'react-leaflet'

function createPinIcon(color, label = '') {
  return L.divIcon({
    className: 'custom-pin',
    html: `<div style="min-width:24px;height:24px;padding:0 5px;border-radius:9999px;background:${color};border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function createAutoIcon(color) {
  return L.divIcon({
    className: 'custom-auto-pin',
    html: `<div style="width:20px;height:20px;border-radius:6px;background:${color};border:2px solid #0f172a;box-shadow:0 2px 5px rgba(0,0,0,0.35);color:#0f172a;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;">A</div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  })
}

const activeStandIcon = createPinIcon('#059669')
const maintStandIcon = createPinIcon('#d97706')
const inactiveStandIcon = createPinIcon('#64748b')

const autoAvailableIcon = createAutoIcon('#34d399')
const autoBusyIcon = createAutoIcon('#fbbf24')
const autoOffIcon = createAutoIcon('#cbd5e1')
const dropPinIcon = createPinIcon('#e11d48', 'D')

function MapClickHandler({ onSelectCoords }) {
  useMapEvents({
    click(e) {
      if (onSelectCoords) {
        onSelectCoords(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)))
      }
    },
  })
  return null
}

export default function ShivamoggaMap({
  stands = [],
  hotspots = [],
  suggestedZones = [],
  sosPins = [],
  liveAutos = [],
  routes = [],
  userLocation = null,
  dropPin = null,
  radiusCenter = null,
  onSelectCoords = null,
  heightClass = 'h-80',
}) {
  const center = [13.9299, 75.5681]

  return (
    <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200`}>
      <MapContainer center={center} zoom={13} scrollWheelZoom={true}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onSelectCoords && <MapClickHandler onSelectCoords={onSelectCoords} />}

        {/* Route Polylines (Fastest / Shortest / Alternative) */}
        {routes.map((rt, idx) => (
          <Polyline
            key={`route-${rt.route_type}-${idx}`}
            positions={rt.polyline}
            pathOptions={{
              color: rt.color || '#059669',
              weight: rt.recommended ? 6 : 4,
              opacity: rt.recommended ? 0.92 : 0.75,
              dashArray: rt.route_type === 'ALTERNATIVE' ? '8, 6' : undefined,
            }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-bold">{rt.title}</div>
                <div>{rt.corridor}</div>
                <div>
                  <strong>{rt.distance_km} km</strong> • <strong>{rt.estimated_mins} min</strong> (Traffic:{' '}
                  {rt.traffic_level})
                </div>
              </div>
            </Popup>
          </Polyline>
        ))}

        {/* Prepaid Auto Stands */}
        {stands.map((s) => {
          const hasAvail = typeof s.available_count === 'number'
          const icon = hasAvail
            ? createPinIcon(
                s.status !== 'ACTIVE' ? '#64748b' : s.available_count > 0 ? '#059669' : '#d97706',
                String(s.available_count)
              )
            : s.status === 'ACTIVE'
            ? activeStandIcon
            : s.status === 'MAINTENANCE'
            ? maintStandIcon
            : inactiveStandIcon

          return (
            <Marker key={`stand-${s.id ?? s.stand_id}`} position={[s.lat, s.lng]} icon={icon}>
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-bold text-slate-900">{s.name}</div>
                  <div className="text-slate-600">{s.area}</div>
                  {hasAvail ? (
                    <div>
                      Available Autos: <strong className="text-emerald-700">{s.available_count}</strong>{' '}
                      | Busy: <strong>{s.busy_count}</strong>
                    </div>
                  ) : (
                    <div>
                      Capacity: <strong>{s.capacity}</strong> | Status: <strong>{s.status}</strong>
                    </div>
                  )}
                  {typeof s.distance_km === 'number' && (
                    <div className="text-indigo-700 font-semibold">{s.distance_km} km away</div>
                  )}
                </div>
              </Popup>
            </Marker>
          )
        })}

        {/* Live Auto-Rickshaws */}
        {liveAutos.map((a) => {
          const icon =
            a.availability_status === 'AVAILABLE'
              ? autoAvailableIcon
              : a.availability_status === 'BUSY_ON_TRIP'
              ? autoBusyIcon
              : autoOffIcon
          return (
            <Marker key={`auto-${a.vehicle_id}`} position={[a.lat, a.lng]} icon={icon}>
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-mono font-extrabold text-slate-900">{a.reg_number}</div>
                  <div>
                    Status: <strong>{a.availability_status.replaceAll('_', ' ')}</strong>
                  </div>
                  <div className="text-slate-600">{a.location_label}</div>
                  {a.night_duty_authorized && (
                    <div className="text-indigo-700 font-semibold">Night-Duty Authorised</div>
                  )}
                </div>
              </Popup>
            </Marker>
          )
        })}

        {/* Optional 10 km Service Radius Overlay */}
        {radiusCenter && (
          <Circle
            center={[radiusCenter.lat, radiusCenter.lng]}
            radius={radiusCenter.radiusMeters || 10000}
            pathOptions={{
              color: '#059669',
              fillColor: '#10b981',
              fillOpacity: 0.06,
              weight: 1.5,
              dashArray: '6, 6',
            }}
          />
        )}

        {/* Drop Destination Pin */}
        {dropPin && (
          <Marker position={[dropPin.lat, dropPin.lng]} icon={dropPinIcon}>
            <Popup>
              <div className="text-xs font-bold text-rose-700">
                Drop Point: {dropPin.label || 'Custom Pin'}
              </div>
            </Popup>
          </Marker>
        )}

        {/* User Location Pin */}
        {userLocation && (
          <CircleMarker
            center={[userLocation.lat, userLocation.lng]}
            radius={9}
            pathOptions={{ color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 0.85 }}
          >
            <Popup>
              <div className="text-xs font-bold">Your Location ({userLocation.label || 'GPS'})</div>
            </Popup>
          </CircleMarker>
        )}

        {hotspots.map((h, idx) => (
          <CircleMarker
            key={`hotspot-${idx}`}
            center={[h.lat, h.lng]}
            radius={h.permit_verified ? 7 : 11}
            pathOptions={{
              color: h.permit_verified ? '#2563eb' : '#dc2626',
              fillColor: h.permit_verified ? '#3b82f6' : '#ef4444',
              fillOpacity: 0.55,
            }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-bold">
                  {h.permit_verified ? 'Field Check' : 'Violation Hotspot'}
                </div>
                <div>{h.label}</div>
                {h.vehicle && <div className="font-mono font-semibold">{h.vehicle}</div>}
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {suggestedZones.map((z, idx) => (
          <CircleMarker
            key={`zone-${idx}`}
            center={[z.lat, z.lng]}
            radius={14}
            pathOptions={{
              color: '#7c3aed',
              fillColor: '#8b5cf6',
              fillOpacity: 0.25,
              dashArray: '4',
            }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-bold text-purple-800">Recommended New Stand</div>
                <div>{z.name}</div>
                <div>Demand Index: {z.demand_score}/100</div>
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {sosPins.map((sos, idx) => (
          <CircleMarker
            key={`sos-${idx}`}
            center={[sos.lat, sos.lng]}
            radius={14}
            pathOptions={{
              color: '#b91c1c',
              fillColor: '#ef4444',
              fillOpacity: 0.75,
            }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-bold text-red-700">ACTIVE SOS: {sos.alert_code}</div>
                <div>Vehicle: {sos.vehicle}</div>
                <div>Status: {sos.status}</div>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  )
}
