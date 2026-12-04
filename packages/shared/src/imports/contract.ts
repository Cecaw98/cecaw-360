// Contrat de données des imports contrôlés (F-024, T11, D-029).
// Colonnes PROPRES À CECAW 360, aux noms neutres. Ce ne sont PAS les noms de tables ou de colonnes
// de CLOUDBANK ou d'AUXOBANK (règle 11) : la correspondance réelle reste à établir avec la DSI
// (docs/database/MAPPING_CLOUDBANK_AUXOBANK.md).
// Ce module ne fait que des contrôles de forme (sans base de données) ; les contrôles de
// cohérence (agence connue, périmètre, client existant…) sont faits par l'API.

export const IMPORT_ENTITY_TYPES = [
  'CLIENT',
  'LOAN',
  'DEBTOR_SNAPSHOT',
  'GUARANTEE',
  'GUARANTOR',
] as const;
export type ImportEntityType = (typeof IMPORT_ENTITY_TYPES)[number];

export const IMPORT_SOURCE_SYSTEMS = ['CLOUDBANK', 'AUXOBANK'] as const;
export type ImportSourceSystem = (typeof IMPORT_SOURCE_SYSTEMS)[number];

export const IMPORT_FORMATS = ['CSV', 'JSON'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const IMPORT_ENTITY_LABELS: Record<ImportEntityType, string> = {
  CLIENT: 'Clients',
  LOAN: 'Crédits',
  DEBTOR_SNAPSHOT: 'Snapshot des débiteurs',
  GUARANTEE: 'Garanties',
  GUARANTOR: 'Cautions',
};

/** Ligne de déclaration obligatoire en tête d'un fichier CSV en mode DEMO. */
export const IMPORT_FICTITIOUS_MARKER = '# DONNEES FICTIVES';
/** Clé JSON équivalente : `{ "donnees_fictives": true, "lignes": [...] }`. */
export const IMPORT_FICTITIOUS_JSON_KEY = 'donnees_fictives';

export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;

export interface ColumnSpec {
  required: boolean;
  kind: 'text' | 'amount' | 'days';
  max?: number;
  /** Description affichée dans le dictionnaire des colonnes et les modèles (D-039). */
  description: string;
  /** Valeur d'exemple FICTIVE, reprise dans la ligne d'exemple des modèles. */
  example: string;
}

/** Statuts et classifications : libellés du système source, à confirmer avec la DSI. */
const SOURCE_LABEL =
  'Libellé tel qu’il figure dans le système source (liste à confirmer avec la DSI).';

export const IMPORT_COLUMNS: Record<ImportEntityType, Record<string, ColumnSpec>> = {
  CLIENT: {
    code_collecteur: {
      required: false,
      kind: 'text',
      max: 64,
      description:
        'Identifiant du collecteur AUXOBANK dans cette agence. Fournir également le nom.',
      example: 'COL-001',
    },
    nom_collecteur: {
      required: false,
      kind: 'text',
      max: 160,
      description: 'Nom du collecteur AUXOBANK propriétaire du portefeuille.',
      example: 'Collectrice exemple',
    },
    identifiant_client: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant unique du client dans le système source.',
      example: 'CB-IMP-000001',
    },
    code_agence: {
      required: true,
      kind: 'text',
      max: 16,
      description: 'Code de l’agence de rattachement (doit exister dans le référentiel CECAW 360).',
      example: 'AG-01',
    },
    nom: {
      required: true,
      kind: 'text',
      max: 200,
      description: 'Nom ou raison sociale du client.',
      example: 'FOTSO Hervé (fictif)',
    },
    type_client: {
      required: true,
      kind: 'text',
      max: 50,
      description: SOURCE_LABEL,
      example: 'PARTICULIER',
    },
    telephone: {
      required: false,
      kind: 'text',
      max: 30,
      description: 'Téléphone principal (facultatif).',
      example: '+237 000 100 001',
    },
    statut: {
      required: true,
      kind: 'text',
      max: 30,
      description: SOURCE_LABEL,
      example: 'ACTIF',
    },
  },
  LOAN: {
    identifiant_credit: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant unique du crédit dans le système source.',
      example: 'CB-IMP-CR-0001',
    },
    identifiant_client: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant du client titulaire, déjà importé.',
      example: 'CB-IMP-000001',
    },
    encours: {
      required: true,
      kind: 'amount',
      description:
        'Encours en FCFA, positif, 2 décimales au plus (« 1250000.00 » ou « 1 250 000,00 »).',
      example: '1250000.00',
    },
    statut_credit: {
      required: true,
      kind: 'text',
      max: 30,
      description: SOURCE_LABEL,
      example: 'IMPAYE',
    },
    jours_retard: {
      required: true,
      kind: 'days',
      description: 'Nombre entier de jours de retard à la date d’arrêté (0 si à jour).',
      example: '42',
    },
  },
  DEBTOR_SNAPSHOT: {
    identifiant_credit: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant du crédit en impayé, déjà importé.',
      example: 'CB-IMP-CR-0001',
    },
    montant_impaye: {
      required: true,
      kind: 'amount',
      description: 'Montant impayé en FCFA, positif, 2 décimales au plus.',
      example: '187500.00',
    },
    jours_retard: {
      required: true,
      kind: 'days',
      description: 'Nombre entier de jours de retard à la date du snapshot.',
      example: '42',
    },
    classification: {
      required: true,
      kind: 'text',
      max: 50,
      description: SOURCE_LABEL,
      example: 'Retard 31-90 j (libellé fictif)',
    },
  },
  // D-041 : garanties et cautions rattachées à un crédit déjà importé.
  GUARANTEE: {
    identifiant_garantie: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant unique de la garantie dans le système source.',
      example: 'CB-IMP-GA-0001',
    },
    identifiant_credit: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant du crédit garanti, déjà importé.',
      example: 'CB-IMP-CR-0001',
    },
    type_garantie: {
      required: true,
      kind: 'text',
      max: 50,
      description: SOURCE_LABEL,
      example: 'HYPOTHEQUE',
    },
    description: {
      required: false,
      kind: 'text',
      max: 500,
      description: 'Description du bien ou de la sûreté (facultatif).',
      example: 'Terrain titré de 500 m² (fictif)',
    },
    adresse: {
      required: false,
      kind: 'text',
      max: 300,
      description: 'Adresse ou emplacement du bien (facultatif).',
      example: 'Quartier Bastos, Yaoundé',
    },
    identifiant_client_proprietaire: {
      required: false,
      kind: 'text',
      max: 64,
      description:
        'Identifiant du client propriétaire du bien, s’il est client (facultatif ; vide pour un tiers).',
      example: 'CB-IMP-000001',
    },
  },
  GUARANTOR: {
    identifiant_caution: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant unique de la caution dans le système source.',
      example: 'CB-IMP-CA-0001',
    },
    identifiant_credit: {
      required: true,
      kind: 'text',
      max: 64,
      description: 'Identifiant du crédit cautionné, déjà importé.',
      example: 'CB-IMP-CR-0001',
    },
    nom: {
      required: true,
      kind: 'text',
      max: 200,
      description: 'Nom de la personne caution.',
      example: 'NGONO Paul (fictif)',
    },
    telephone: {
      required: false,
      kind: 'text',
      max: 30,
      description: 'Téléphone de la caution (facultatif).',
      example: '+237 000 200 001',
    },
    description: {
      required: false,
      kind: 'text',
      max: 500,
      description: 'Lien avec l’emprunteur ou précision utile (facultatif).',
      example: 'Frère de l’emprunteur (fictif)',
    },
  },
};

/** Colonne identifiant la ligne (doublons dans un même fichier). */
export const IMPORT_KEY_COLUMN: Record<ImportEntityType, string> = {
  CLIENT: 'identifiant_client',
  LOAN: 'identifiant_credit',
  DEBTOR_SNAPSHOT: 'identifiant_credit',
  GUARANTEE: 'identifiant_garantie',
  GUARANTOR: 'identifiant_caution',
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

// ------------------------------------------------------------------ modèles de chargement (D-039)

const TEMPLATE_SLUG: Record<ImportEntityType, string> = {
  CLIENT: 'clients',
  LOAN: 'credits',
  DEBTOR_SNAPSHOT: 'snapshot_debiteurs',
  GUARANTEE: 'garanties',
  GUARANTOR: 'cautions',
};

const KIND_LABEL: Record<ColumnSpec['kind'], string> = {
  text: 'Texte',
  amount: 'Montant décimal',
  days: 'Nombre entier de jours',
};

export interface ImportColumnDoc {
  name: string;
  required: boolean;
  format: string;
  description: string;
  example: string;
}

/** Dictionnaire des colonnes d'une entité, dans l'ordre du contrat. */
export function importColumnDocs(entity: ImportEntityType): ImportColumnDoc[] {
  return Object.entries(IMPORT_COLUMNS[entity]).map(([name, c]) => ({
    name,
    required: c.required,
    format: c.max ? `${KIND_LABEL[c.kind]} (${c.max} caractères au plus)` : KIND_LABEL[c.kind],
    description: c.description,
    example: c.example,
  }));
}

export interface ImportTemplate {
  filename: string;
  mimeType: string;
  content: string;
}

const csvCell = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Modèle de chargement d'une entité, généré depuis le contrat (jamais une copie à maintenir).
 * Avec `example`, il porte la déclaration de données fictives et une ligne d'exemple fictive,
 * importable telle quelle en mode DEMO ; sans, l'en-tête seul (CSV) ou une ligne vide (JSON).
 * Le CSV commence par un BOM UTF-8 pour que les tableurs affichent correctement les accents.
 */
export function buildImportTemplate(
  entity: ImportEntityType,
  format: ImportFormat,
  options: { example: boolean },
): ImportTemplate {
  const columns = Object.entries(IMPORT_COLUMNS[entity]).map(
    ([name, column]): [string, ColumnSpec] =>
      ['code_collecteur', 'nom_collecteur'].includes(name)
        ? [name, { ...column, example: '' }]
        : [name, column],
  );
  const base = `MODELE_${TEMPLATE_SLUG[entity]}`;
  if (format === 'CSV') {
    const lines = [
      ...(options.example ? [IMPORT_FICTITIOUS_MARKER] : []),
      columns.map(([name]) => name).join(';'),
      ...(options.example ? [columns.map(([, c]) => csvCell(c.example)).join(';')] : []),
    ];
    return {
      filename: `${base}.csv`,
      mimeType: 'text/csv;charset=utf-8',
      content: `\uFEFF${lines.join('\r\n')}\r\n`,
    };
  }
  const row = Object.fromEntries(
    columns.map(([name, c]) => [name, options.example ? c.example : '']),
  );
  const doc = options.example
    ? { [IMPORT_FICTITIOUS_JSON_KEY]: true, lignes: [row] }
    : { lignes: [row] };
  return {
    filename: `${base}.json`,
    mimeType: 'application/json;charset=utf-8',
    content: `${JSON.stringify(doc, null, 2)}\n`,
  };
}
