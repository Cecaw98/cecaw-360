'use client';

// Carte des lieux (D-017) : fonds OpenStreetMap en ligne, attribution obligatoire.
// Chargée uniquement côté navigateur (Leaflet ne supporte pas le rendu serveur).
import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { type MapLocation, STATUS_COLORS } from './status';

function FitBounds({ points }: { points: MapLocation[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 0) {
      map.fitBounds(
        points.map((p) => [p.latitude, p.longitude] as [number, number]),
        { padding: [30, 30], maxZoom: 15 },
      );
    }
  }, [map, points]);
  return null;
}

export default function LocationsMap({
  points,
  onSelect,
  onTilesError,
}: {
  points: MapLocation[];
  onSelect: (id: string) => void;
  onTilesError: () => void;
}) {
  return (
    <MapContainer
      center={[4.05, 9.7]}
      zoom={12}
      className="h-[480px] w-full rounded-lg"
      scrollWheelZoom
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; les contributeurs d’<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        eventHandlers={{ tileerror: onTilesError }}
      />
      <FitBounds points={points} />
      {points.map((p) => (
        <CircleMarker
          key={p.id}
          center={[p.latitude, p.longitude]}
          radius={7}
          pathOptions={{
            color: '#ffffff',
            weight: 1.5,
            fillColor: STATUS_COLORS[p.verificationStatus] ?? '#7a8494',
            fillOpacity: 0.9,
          }}
          eventHandlers={{ click: () => onSelect(p.id) }}
        >
          <Popup>
            <strong>{p.ownerLabel}</strong>
            <br />
            {p.addressText}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
