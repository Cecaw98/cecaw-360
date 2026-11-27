// Dates : stockage UTC, affichage Africa/Douala (règle 10).
import { DISPLAY_LOCALE, DISPLAY_TIME_ZONE } from '../constants/index.js';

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

/** Ex. « 17/12/2026 » à l'heure de Douala. */
export function formatDateDouala(value: Date | string): string {
  return dateFormatter.format(toDate(value));
}
