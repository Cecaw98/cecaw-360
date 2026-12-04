// Dates : stockage UTC, affichage Africa/Douala (règle 10).
import { DISPLAY_LOCALE, DISPLAY_TIME_ZONE } from '../constants/index';

const dateTimeFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: DISPLAY_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: DISPLAY_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Ex. « 17/12/2026 10:25 » à l'heure de Douala. */
export function formatDateTimeDouala(value: Date | string): string {
  return dateTimeFormatter.format(toDate(value));
}

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Jour calendaire à Douala au format AAAA-MM-JJ (regroupements par jour). */
export function doualaDayKey(value: Date | string): string {
  return dayKeyFormatter.format(toDate(value));
}

/**
 * Décalage fixe de Douala (UTC+1, pas d'heure d'été au Cameroun). Utilisé uniquement pour
 * convertir une saisie « date + heure locale » en instant UTC.
 */
export const DOUALA_UTC_OFFSET = '+01:00';

/** Saisie locale (AAAA-MM-JJ, HH:MM) à Douala -> ISO UTC. */
export function doualaLocalToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00${DOUALA_UTC_OFFSET}`).toISOString();
}

/** Période d'un mois civil à Douala, début inclus et mois suivant exclu. */
export function doualaMonthPeriod(month: string): { from: string; to: string } {
  const match = /^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError('Le mois doit être au format AAAA-MM.');

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  const nextMonthStart = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

  return {
    from: doualaLocalToIso(`${month}-01`, '00:00'),
    to: doualaLocalToIso(nextMonthStart, '00:00'),
  };
}

/** Heure locale à Douala (HH:MM) d'un instant. */
export function doualaTime(value: Date | string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: DISPLAY_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(toDate(value));
}

/** Ex. « 17/12/2026 » à l'heure de Douala. */
export function formatDateDouala(value: Date | string): string {
  return dateFormatter.format(toDate(value));
}
