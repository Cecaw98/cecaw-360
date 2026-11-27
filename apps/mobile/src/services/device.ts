// Abstraction des capacités du terminal (§2.3) : l'application n'appelle jamais directement
// les API du navigateur, afin de faciliter une migration future vers Expo / React Native.
// Étape 1 : connectivité. Étape 3 : position GPS PONCTUELLE (jamais de suivi continu) et photo.
import { useSyncExternalStore } from 'react';

export interface DeviceCapabilities {
  isOnline(): boolean;
  onConnectivityChange(listener: () => void): () => void;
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
