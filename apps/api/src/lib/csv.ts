// Export CSV contrôlé (§4.32) : séparateur « ; » et BOM UTF-8 (ouverture correcte dans un tableur
// configuré en français), en-tête de mentions obligatoires, neutralisation des formules.

export interface ExportHeader {
  title: string;
  institution: string;
  scope: string;
  producedAt: string;
  period: string;
  author: string;
  source: string;
  demoNotice: string | null;
}

/**
 * Une cellule commençant par = + - @ (ou tabulation / retour chariot) serait interprétée comme une
 * formule par un tableur : elle est préfixée d'une apostrophe (injection CSV, OWASP).
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(header: ExportHeader, columns: string[], rows: unknown[][]): Buffer {
  const lines = [
    [header.title],
    ['Institution', header.institution],
    ['Périmètre', header.scope],
    ['Période concernée', header.period],
    ['Date de production', header.producedAt],
    ['Auteur de l’export', header.author],
    ['Source des chiffres', header.source],
    ...(header.demoNotice ? [[header.demoNotice]] : []),
    [],
    columns,
    ...rows,
  ];
  const text = lines.map((l) => l.map(csvCell).join(';')).join('\r\n');
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`${text}\r\n`, 'utf8')]);
}
