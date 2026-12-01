// Contrat de données des imports contrôlés (F-024, T11, D-029).
// Colonnes PROPRES À CECAW 360, aux noms neutres. Ce ne sont PAS les noms de tables ou de colonnes
// de CLOUDBANK ou d'AUXOBANK (règle 11) : la correspondance réelle reste à établir avec la DSI
// (docs/database/MAPPING_CLOUDBANK_AUXOBANK.md).
// Ce module ne fait que des contrôles de forme (sans base de données) ; les contrôles de
// cohérence (agence connue, périmètre, client existant…) sont faits par l'API.

export const IMPORT_ENTITY_TYPES = ['CLIENT', 'LOAN', 'DEBTOR_SNAPSHOT'] as const;
export type ImportEntityType = (typeof IMPORT_ENTITY_TYPES)[number];

export const IMPORT_SOURCE_SYSTEMS = ['CLOUDBANK', 'AUXOBANK'] as const;
export type ImportSourceSystem = (typeof IMPORT_SOURCE_SYSTEMS)[number];

export const IMPORT_FORMATS = ['CSV', 'JSON'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const IMPORT_ENTITY_LABELS: Record<ImportEntityType, string> = {
  CLIENT: 'Clients',
  LOAN: 'Crédits',
  DEBTOR_SNAPSHOT: 'Snapshot des débiteurs',
};

/** Ligne de déclaration obligatoire en tête d'un fichier CSV en mode DEMO. */
export const IMPORT_FICTITIOUS_MARKER = '# DONNEES FICTIVES';
/** Clé JSON équivalente : `{ "donnees_fictives": true, "lignes": [...] }`. */
export const IMPORT_FICTITIOUS_JSON_KEY = 'donnees_fictives';

export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;

interface ColumnSpec {
  required: boolean;
  kind: 'text' | 'amount' | 'days';
  max?: number;
}

export const IMPORT_COLUMNS: Record<ImportEntityType, Record<string, ColumnSpec>> = {
  CLIENT: {
    identifiant_client: { required: true, kind: 'text', max: 64 },
    code_agence: { required: true, kind: 'text', max: 16 },
    nom: { required: true, kind: 'text', max: 200 },
    type_client: { required: true, kind: 'text', max: 50 },
    telephone: { required: false, kind: 'text', max: 30 },
    statut: { required: true, kind: 'text', max: 30 },
  },
  LOAN: {
    identifiant_credit: { required: true, kind: 'text', max: 64 },
    identifiant_client: { required: true, kind: 'text', max: 64 },
    encours: { required: true, kind: 'amount' },
    statut_credit: { required: true, kind: 'text', max: 30 },
    jours_retard: { required: true, kind: 'days' },
  },
  DEBTOR_SNAPSHOT: {
    identifiant_credit: { required: true, kind: 'text', max: 64 },
    montant_impaye: { required: true, kind: 'amount' },
    jours_retard: { required: true, kind: 'days' },
    classification: { required: true, kind: 'text', max: 50 },
  },
};

/** Colonne identifiant la ligne (doublons dans un même fichier). */
export const IMPORT_KEY_COLUMN: Record<ImportEntityType, string> = {
  CLIENT: 'identifiant_client',
  LOAN: 'identifiant_credit',
  DEBTOR_SNAPSHOT: 'identifiant_credit',
};

export interface ImportRow {
  /** Ligne du fichier CSV (1 = première ligne) ou rang dans le tableau JSON (1 = premier). */
  rowNumber: number;
  values: Record<string, string>;
}

export interface ParsedImportFile {
  fictitious: boolean;
  rows: ImportRow[];
}

/** Erreur qui refuse le fichier entier (structure), par opposition au rejet d'une ligne. */
export class ImportFileError extends Error {
  constructor(
    readonly code:
      | 'EMPTY_FILE'
      | 'INVALID_HEADER'
      | 'INVALID_JSON'
      | 'TOO_MANY_ROWS'
      | 'FILE_TOO_LARGE'
      | 'NOT_FICTITIOUS',
    message: string,
  ) {
    super(message);
  }
}

export type RowCheck =
  | { ok: true; values: Record<string, string> }
  | { ok: false; code: 'REQUIRED_FIELD' | 'INVALID_FORMAT'; message: string };

/** Découpe une ligne CSV séparée par « ; » (guillemets doubles et "" pris en charge). */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ';') {
      cells.push(cell);
      cell = '';
    } else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

function checkHeader(entity: ImportEntityType, columns: string[]) {
  const spec = IMPORT_COLUMNS[entity];
  const unknown = columns.filter((c) => !(c in spec));
  const missing = Object.entries(spec)
    .filter(([name, s]) => s.required && !columns.includes(name))
    .map(([name]) => name);
  if (unknown.length || missing.length) {
    const parts = [
      missing.length ? `colonnes manquantes : ${missing.join(', ')}` : '',
      unknown.length ? `colonnes inconnues : ${unknown.join(', ')}` : '',
    ].filter(Boolean);
    throw new ImportFileError(
      'INVALID_HEADER',
      `En-tête non conforme au contrat « ${IMPORT_ENTITY_LABELS[entity]} » (${parts.join(' ; ')}).`,
    );
  }
}

/** Analyse la structure d'un fichier. Lève ImportFileError si le fichier entier est refusé. */
export function parseImportFile(
  entity: ImportEntityType,
  format: ImportFormat,
  content: string,
): ParsedImportFile {
  if (new TextEncoder().encode(content).length > IMPORT_MAX_BYTES)
    throw new ImportFileError('FILE_TOO_LARGE', 'Fichier trop volumineux (4 Mo au plus).');
  const text = content.replace(/^\uFEFF/, '');
  if (!text.trim()) throw new ImportFileError('EMPTY_FILE', 'Le fichier est vide.');

  let fictitious = false;
  const rows: ImportRow[] = [];
  if (format === 'CSV') {
    const lines = text.split(/\r?\n/);
    let i = 0;
    if (lines[0]?.trim().toUpperCase() === IMPORT_FICTITIOUS_MARKER) {
      fictitious = true;
      i = 1;
    }
    const header = splitCsvLine(lines[i] ?? '').map((h) => h.toLowerCase());
    checkHeader(entity, header);
    for (let n = i + 1; n < lines.length; n++) {
      if (!lines[n]!.trim()) continue;
      const cells = splitCsvLine(lines[n]!);
      rows.push({
        rowNumber: n + 1,
        values: Object.fromEntries(header.map((h, k) => [h, cells[k] ?? ''])),
      });
    }
  } else {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      throw new ImportFileError('INVALID_JSON', 'Le fichier JSON est illisible.');
    }
    const obj = doc as Record<string, unknown> | null;
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lignes))
      throw new ImportFileError(
        'INVALID_JSON',
        'Le fichier JSON doit contenir un tableau « lignes ».',
      );
    fictitious = obj[IMPORT_FICTITIOUS_JSON_KEY] === true;
    const lignes = obj.lignes as unknown[];
    const columns = new Set<string>();
    lignes.forEach((l, k) => {
      if (!l || typeof l !== 'object' || Array.isArray(l))
        throw new ImportFileError('INVALID_JSON', `La ligne ${k + 1} n'est pas un objet.`);
      const values: Record<string, string> = {};
      for (const [key, v] of Object.entries(l as Record<string, unknown>)) {
        columns.add(key.toLowerCase());
        values[key.toLowerCase()] = v === null || v === undefined ? '' : String(v).trim();
      }
      rows.push({ rowNumber: k + 1, values });
    });
    // Colonnes facultatives absentes de toutes les lignes : tolérées ; inconnues : refusées.
    const required = Object.entries(IMPORT_COLUMNS[entity])
      .filter(([, s]) => s.required)
      .map(([n]) => n);
    checkHeader(entity, lignes.length ? [...new Set([...columns, ...required])] : required);
  }
  if (rows.length === 0)
    throw new ImportFileError('EMPTY_FILE', 'Le fichier ne contient aucune ligne.');
  if (rows.length > IMPORT_MAX_ROWS)
    throw new ImportFileError(
      'TOO_MANY_ROWS',
      `Trop de lignes (${rows.length}) : ${IMPORT_MAX_ROWS} au plus par fichier.`,
    );
  return { fictitious, rows };
}

/**
 * Contrôle de forme d'une ligne. Les montants sont renvoyés normalisés (point décimal, chaîne :
 * jamais de nombre flottant, règle 10) ; « 1 250 000,50 » devient « 1250000.50 ».
 */
export function checkImportRow(entity: ImportEntityType, values: Record<string, string>): RowCheck {
  const out: Record<string, string> = {};
  for (const [name, spec] of Object.entries(IMPORT_COLUMNS[entity])) {
    const raw = (values[name] ?? '').trim();
    if (!raw) {
      if (spec.required)
        return { ok: false, code: 'REQUIRED_FIELD', message: `Champ « ${name} » obligatoire.` };
      continue;
    }
    if (spec.kind === 'amount') {
      const v = raw.replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
      if (!/^\d{1,16}(\.\d{1,2})?$/.test(v))
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          message: `« ${name} » : montant positif attendu (2 décimales au plus).`,
        };
      out[name] = v;
    } else if (spec.kind === 'days') {
      if (!/^\d{1,5}$/.test(raw))
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          message: `« ${name} » : nombre entier de jours attendu.`,
        };
      out[name] = String(Number(raw));
    } else {
      if (spec.max && raw.length > spec.max)
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          message: `« ${name} » : ${spec.max} caractères au plus.`,
        };
      out[name] = raw;
    }
  }
  return { ok: true, values: out };
}
