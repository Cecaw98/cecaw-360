// Abstraction des capacités du terminal (§2.3) : l'application n'appelle jamais directement les
// API du navigateur, afin de faciliter une migration vers Expo / React Native.
// GPS : capture PONCTUELLE uniquement (getCurrentPosition), JAMAIS de watchPosition (règle 4).
import { EVIDENCE_MAX_BYTES, type GpsCaptureInput, type GpsUnavailableReason } from '@cecaw/shared';
import { useSyncExternalStore } from 'react';

export type CaptureResult =
  { gps: GpsCaptureInput } | { gpsUnavailableReason: GpsUnavailableReason };

export interface DeviceCapabilities {
  isOnline(): boolean;
  onConnectivityChange(listener: () => void): () => void;
  /** Une seule position, à l'instant de l'action de l'agent. */
  capturePositionOnce(): Promise<CaptureResult>;
}

export const browserDevice: DeviceCapabilities = {
  isOnline: () => navigator.onLine,
  onConnectivityChange(listener) {
    window.addEventListener('online', listener);
    window.addEventListener('offline', listener);
    return () => {
      window.removeEventListener('online', listener);
      window.removeEventListener('offline', listener);
    };
  },
  capturePositionOnce() {
    return new Promise((resolve) => {
      if (!('geolocation' in navigator)) {
        resolve({ gpsUnavailableReason: 'NOT_SUPPORTED' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            gps: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
              capturedAtDevice: new Date(pos.timestamp || Date.now()).toISOString(),
            },
          }),
        (err) =>
          resolve({
            gpsUnavailableReason:
              err.code === err.PERMISSION_DENIED
                ? 'PERMISSION_DENIED'
                : err.code === err.TIMEOUT
                  ? 'TIMEOUT'
                  : 'POSITION_UNAVAILABLE',
          }),
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
      );
    });
  },
};

export function useOnline(device: DeviceCapabilities = browserDevice): boolean {
  return useSyncExternalStore(device.onConnectivityChange, device.isOnline, () => true);
}

/** Identifiant de terminal pseudonyme, propre à ce navigateur (sans donnée personnelle). */
export function deviceId(): string {
  const KEY = 'cecaw360.deviceId';
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}

/**
 * Compression d'une photo avant mise en file (§4.14) : redimensionnement à 1600 px et
 * réencodage JPEG. Le réencodage supprime au passage les métadonnées EXIF de l'appareil.
 */
export async function compressPhoto(
  file: File,
  maxSide = 1600,
  quality = 0.72,
): Promise<{ data: ArrayBuffer; mimeType: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Format refusé : seules les photos JPEG, PNG ou WebP sont acceptées.');
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Compression impossible.'))),
      'image/jpeg',
      quality,
    ),
  );
  if (blob.size > EVIDENCE_MAX_BYTES)
    throw new Error('Photo trop volumineuse même après compression (5 Mo maximum).');
  return { data: await blob.arrayBuffer(), mimeType: 'image/jpeg' };
}
