'use client';

// Carte des relevés ponctuels (D-042) : dernières positions ou parcours reconstitué.
// Fond OpenStreetMap en ligne ; chargée uniquement côté navigateur.
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect } from 'react';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  detail: string;
  /** Position récente (bleu) ou ancienne (gris). */
  stale?: boolean;
  /** Numéro d'ordre dans un parcours. */
  order?: number;
}

const BLUE = '#2453A6';
const GREY = '#7a8494';

function FitBounds({ markers }: { markers: MapMarker[] }) {
  const map = useMap();
  // Recadrage seulement quand les positions changent (pas à chaque rendu de la page).
  const key = markers.map((m) => `${m.latitude},${m.longitude}`).join(';');
  useEffect(() => {
    if (!key) return;
    map.fitBounds(
      key.split(';').map((p) => p.split(',').map(Number) as [number, number]),
      { padding: [40, 40], maxZoom: 16 },
    );
  }, [map, key]);
  return null;
}

const numbered = (order: number) =>
  L.divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:${BLUE};color:#fff;font:600 11px/1 sans-serif;border:2px solid #fff;box-shadow:0 0 0 1px ${BLUE}">${order}</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });

export default function FieldMap({
  markers,
  itinerary,
  onTilesError,
}: {
  markers: MapMarker[];
  /** Relie les marqueurs dans l'ordre, en pointillés (liaison directe, pas le trajet réel). */
  itinerary?: boolean;
  onTilesError: () => void;
}) {
  return (
    <MapContainer
      center={[4.05, 9.7]}
      zoom={12}
      className="h-[520px] w-full rounded-lg"
      scrollWheelZoom
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; les contributeurs d’<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        eventHandlers={{ tileerror: onTilesError }}
      />
      <FitBounds markers={markers} />
      {itinerary && markers.length > 1 && (
        <Polyline
          positions={markers.map((m) => [m.latitude, m.longitude] as [number, number])}
          pathOptions={{ color: BLUE, weight: 2, dashArray: '6 6', opacity: 0.8 }}
        />
      )}
      {markers.map((m) =>
        itinerary && m.order !== undefined ? (
          <Marker key={m.id} position={[m.latitude, m.longitude]} icon={numbered(m.order)}>
            <Popup>
              <strong>{m.title}</strong>
              <br />
              {m.detail}
            </Popup>
          </Marker>
        ) : (
          <CircleMarker
            key={m.id}
            center={[m.latitude, m.longitude]}
            radius={8}
            pathOptions={{
              color: '#ffffff',
              weight: 1.5,
              fillColor: m.stale ? GREY : BLUE,
              fillOpacity: 0.9,
            }}
          >
            <Popup>
              <strong>{m.title}</strong>
              <br />
              {m.detail}
            </Popup>
          </CircleMarker>
        ),
      )}
    </MapContainer>
  );
}
