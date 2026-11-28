// Chiffrement local des données hors connexion (D-016).
// Clé AES-GCM 256 bits générée par le navigateur, NON EXTRACTIBLE : le JavaScript peut s'en
// servir mais ne peut pas lire sa valeur. Elle est conservée dans IndexedDB (un CryptoKey se
// stocke tel quel) et détruite à la déconnexion avec les données qu'elle protège.
// Limite documentée : n'empêche pas l'usage par une personne disposant de la session ouverte.

export interface Sealed {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export interface KeyProvider {
  getKey(): Promise<CryptoKey>;
}

export function generateKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(provider: KeyProvider, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await provider.getKey(),
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return { iv, data };
}

export async function open<T>(provider: KeyProvider, sealed: Sealed): Promise<T> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv },
    await provider.getKey(),
    sealed.data,
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export async function sealBytes(provider: KeyProvider, bytes: ArrayBuffer): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    iv,
    data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await provider.getKey(), bytes),
  };
}

export async function openBytes(provider: KeyProvider, sealed: Sealed): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv },
    await provider.getKey(),
    sealed.data,
  );
}
