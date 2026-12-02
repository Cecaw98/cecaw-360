import { describe, expect, it } from 'vitest';
import {
  IMPORT_COLUMNS,
  IMPORT_FICTITIOUS_MARKER,
  IMPORT_MAX_ROWS,
  ImportFileError,
  buildImportTemplate,
  checkImportRow,
  importColumnDocs,
  parseImportFile,
} from './contract';

const CSV_CLIENTS = [
  '# DONNEES FICTIVES',
  'identifiant_client;code_agence;nom;type_client;telephone;statut',
  'CB-IMP-000001;AG-01;"MBARGA; Paul";PARTICULIER;+237 000 000 001;ACTIF',
  '',
  'CB-IMP-000002;AG-02;ESSOMBA Claire;PARTICULIER;;ACTIF',
].join('\r\n');

describe('parseImportFile — CSV', () => {
  it('lit le marqueur fictif, l’en-tête, les guillemets et numérote les lignes du fichier', () => {
    const f = parseImportFile('CLIENT', 'CSV', `\uFEFF${CSV_CLIENTS}`);
    expect(f.fictitious).toBe(true);
    expect(f.rows).toHaveLength(2);
    expect(f.rows[0]).toEqual({
      rowNumber: 3,
      values: {
        identifiant_client: 'CB-IMP-000001',
        code_agence: 'AG-01',
        nom: 'MBARGA; Paul',
        type_client: 'PARTICULIER',
        telephone: '+237 000 000 001',
        statut: 'ACTIF',
      },
    });
    expect(f.rows[1]!.rowNumber).toBe(5);
  });

  it('sans marqueur : fichier non déclaré fictif', () => {
    const f = parseImportFile('CLIENT', 'CSV', CSV_CLIENTS.split('\r\n').slice(1).join('\n'));
    expect(f.fictitious).toBe(false);
    expect(f.rows[0]!.rowNumber).toBe(2);
  });

  it('refuse un en-tête non conforme, en nommant les colonnes', () => {
    const run = () => parseImportFile('LOAN', 'CSV', 'identifiant_credit;montant\nX;1');
    expect(run).toThrow(ImportFileError);
    expect(run).toThrow(/manquantes : identifiant_client, encours, statut_credit, jours_retard/);
    expect(run).toThrow(/inconnues : montant/);
  });

  it('refuse un fichier vide ou trop long', () => {
    expect(() => parseImportFile('CLIENT', 'CSV', '  \n')).toThrow(/vide/);
    const header = 'identifiant_credit;montant_impaye;jours_retard;classification';
    expect(() => parseImportFile('DEBTOR_SNAPSHOT', 'CSV', header)).toThrow(/aucune ligne/);
    const many = [header, ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, i) => `C${i};1;1;X`)];
    expect(() => parseImportFile('DEBTOR_SNAPSHOT', 'CSV', many.join('\n'))).toThrow(
      /Trop de lignes/,
    );
  });
});

describe('parseImportFile — JSON', () => {
  it('lit la déclaration et les lignes ; colonne facultative absente tolérée', () => {
    const f = parseImportFile(
      'CLIENT',
      'JSON',
      JSON.stringify({
        donnees_fictives: true,
        lignes: [
          {
            identifiant_client: 'AX-IMP-1',
            code_agence: 'AG-03',
            nom: 'NGO Rose',
            type_client: 'PARTICULIER',
            statut: 'ACTIF',
          },
        ],
      }),
    );
    expect(f).toMatchObject({ fictitious: true, rows: [{ rowNumber: 1 }] });
  });

  it('refuse un JSON illisible, sans tableau « lignes » ou avec une colonne inconnue', () => {
    expect(() => parseImportFile('CLIENT', 'JSON', '{')).toThrow(/illisible/);
    expect(() => parseImportFile('CLIENT', 'JSON', '{"rows":[]}')).toThrow(/lignes/);
    expect(() =>
      parseImportFile(
        'DEBTOR_SNAPSHOT',
        'JSON',
        JSON.stringify({
          lignes: [
            {
              identifiant_credit: 'L1',
              montant_impaye: 1,
              jours_retard: 2,
              classification: 'X',
              agence: 'AG-01',
            },
          ],
        }),
      ),
    ).toThrow(/inconnues : agence/);
  });
});

describe('checkImportRow', () => {
  it('normalise les montants en chaîne décimale, sans flottant', () => {
    const r = checkImportRow('LOAN', {
      identifiant_credit: 'L1',
      identifiant_client: 'C1',
      encours: '1 250 000,50',
      statut_credit: 'IMPAYE',
      jours_retard: '045',
    });
    expect(r).toEqual({
      ok: true,
      values: {
        identifiant_credit: 'L1',
        identifiant_client: 'C1',
        encours: '1250000.50',
        statut_credit: 'IMPAYE',
        jours_retard: '45',
      },
    });
  });

  it('rejette champ manquant, montant négatif ou à 3 décimales, jours non entiers', () => {
    const base = {
      identifiant_credit: 'L1',
      montant_impaye: '10',
      jours_retard: '3',
      classification: 'X',
    };
    expect(checkImportRow('DEBTOR_SNAPSHOT', { ...base, classification: '' })).toMatchObject({
      ok: false,
      code: 'REQUIRED_FIELD',
    });
    for (const montant_impaye of ['-5', '1.234', 'abc'])
      expect(checkImportRow('DEBTOR_SNAPSHOT', { ...base, montant_impaye })).toMatchObject({
        ok: false,
        code: 'INVALID_FORMAT',
      });
    expect(checkImportRow('DEBTOR_SNAPSHOT', { ...base, jours_retard: '2.5' })).toMatchObject({
      ok: false,
      code: 'INVALID_FORMAT',
    });
  });

  it('accepte l’absence d’une colonne facultative, refuse un texte trop long', () => {
    const c = {
      identifiant_client: 'C1',
      code_agence: 'AG-01',
      nom: 'X',
      type_client: 'PARTICULIER',
      statut: 'ACTIF',
    };
    expect(checkImportRow('CLIENT', c).ok).toBe(true);
    expect(checkImportRow('CLIENT', { ...c, nom: 'x'.repeat(201) })).toMatchObject({
      ok: false,
      code: 'INVALID_FORMAT',
    });
  });
});

describe('Modèles de chargement (D-039)', () => {
  const entities = ['CLIENT', 'LOAN', 'DEBTOR_SNAPSHOT'] as const;
  const formats = ['CSV', 'JSON'] as const;
  for (const entity of entities)
    for (const format of formats) {
      it(`${entity} ${format} avec exemple : relu par l’analyseur réel, fictif et ligne valide`, () => {
        const t = buildImportTemplate(entity, format, { example: true });
        expect(t.filename).toMatch(format === 'CSV' ? /^MODELE_.+\.csv$/ : /^MODELE_.+\.json$/);
        const parsed = parseImportFile(entity, format, t.content);
        expect(parsed.fictitious).toBe(true);
        expect(parsed.rows).toHaveLength(1);
        expect(checkImportRow(entity, parsed.rows[0]!.values).ok).toBe(true);
        expect(Object.keys(parsed.rows[0]!.values)).toEqual(Object.keys(IMPORT_COLUMNS[entity]));
      });
      it(`${entity} ${format} sans exemple : en-tête conforme, aucune donnée ni marqueur fictif`, () => {
        const t = buildImportTemplate(entity, format, { example: false });
        expect(t.content).not.toContain(IMPORT_FICTITIOUS_MARKER);
        if (format === 'CSV') {
          // En-tête accepté : le refus porte sur l'absence de ligne, pas sur les colonnes.
          expect(() => parseImportFile(entity, format, t.content)).toThrow(
            expect.objectContaining({ code: 'EMPTY_FILE' }),
          );
        } else {
          const parsed = parseImportFile(entity, format, t.content);
          expect(parsed.fictitious).toBe(false);
          expect(checkImportRow(entity, parsed.rows[0]!.values)).toMatchObject({
            ok: false,
            code: 'REQUIRED_FIELD',
          });
        }
      });
    }
  it('le dictionnaire suit l’ordre du contrat et décrit chaque colonne', () => {
    for (const entity of entities) {
      const docs = importColumnDocs(entity);
      expect(docs.map((d) => d.name)).toEqual(Object.keys(IMPORT_COLUMNS[entity]));
      for (const d of docs) {
        expect(d.description.length).toBeGreaterThan(5);
        expect(d.example).not.toBe('');
      }
    }
  });
  it('le CSV porte un BOM UTF-8 et des fins de ligne Windows pour les tableurs', () => {
    const t = buildImportTemplate('DEBTOR_SNAPSHOT', 'CSV', { example: true });
    expect(t.content.startsWith('\uFEFF')).toBe(true);
    expect(t.content).toContain('\r\n');
  });
});
