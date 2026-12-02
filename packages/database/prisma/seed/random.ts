// Outils déterministes du seed (D-012) : même graine => mêmes données, mêmes identifiants.
import { createHash } from 'node:crypto';

/** Générateur pseudo-aléatoire mulberry32, reproductible. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('pick() sur une liste vide');
    return items[Math.floor(this.next() * items.length)]!;
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** Décalage aléatoire autour d'une coordonnée, en degrés (~111 km par degré). */
  jitter(value: number, maxMeters: number): number {
    return value + ((this.next() * 2 - 1) * maxMeters) / 111_000;
  }
}

const NAMESPACE = 'cecaw360-demo-seed';

/** UUID v5-like déterministe : clé naturelle du seed -> identifiant stable. */
export function seedId(kind: string, key: string | number): string {
  const h = createHash('sha1').update(`${NAMESPACE}:${kind}:${key}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x50;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/**
 * Date d'ancrage (D-007) : DEMO_ANCHOR_DATE, sinon la date du jour, à minuit UTC.
 * `raw = null` ignore la variable : les bases de TEST sont toujours ancrées au jour réel, car
 * les tests et les périodes par défaut de l'API se calculent depuis la date courante (D-040).
 */
export function anchorDate(raw: string | null = process.env.DEMO_ANCHOR_DATE?.trim() || null): Date {
  if (raw) {
    const d = new Date(`${raw}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()))
      throw new Error(`DEMO_ANCHOR_DATE invalide : « ${raw} » (AAAA-MM-JJ attendu).`);
    return d;
  }
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}
