// Compte rendu PDF (F-011). Polices standard PDF (Helvetica, encodage WinAnsi) : seuls des
// caractères latins sont utilisés. Mentions obligatoires : institution, mode, auteur de
// l'export, date de production, empreinte du rapport.
import {
  COHERENCE_LABELS,
  DEMO_BANNER_TEXT,
  INSTITUTION_NAME,
  PRODUCT_NAME,
  type FormField,
  type ReportDetail,
  formatDateTimeDouala,
} from '@cecaw/shared';
import PDFDocument from 'pdfkit';

const BLUE = '#102B70';
const GRAY = '#485467';

function display(field: FormField, value: unknown): string {
  if (value === undefined || value === null || value === '') return '-';
  if (field.type === 'boolean') return value === true ? 'Oui' : 'Non';
  if (field.type === 'select')
    return field.options?.find((o) => o.value === value)?.label ?? String(value);
  if (field.type === 'multiselect' && Array.isArray(value)) {
    return value.map((v) => field.options?.find((o) => o.value === v)?.label ?? v).join(', ');
  }
  if (field.type === 'decimal') return `${Number(value).toLocaleString('fr-FR')} FCFA`;
  if (field.type === 'date' && typeof value === 'string')
    return value.split('-').reverse().join('/');
  return String(value);
}

/** Remplace les caractères hors WinAnsi (flèches, etc.) pour un rendu fiable. */
const WIN_ANSI_EXTRAS = new Set(['’', '–', '—', '…', '€']);
const safe = (s: string) =>
  [...s.replaceAll('→', '->').replaceAll('≥', '>=')]
    .map((ch) => (ch.codePointAt(0)! <= 0xff || WIN_ANSI_EXTRAS.has(ch) ? ch : '?'))
    .join('');

export function renderReportPdf(
  report: ReportDetail,
  meta: { exportedBy: string; demo: boolean },
): Promise<Buffer> {
  return new Promise((resolvePdf, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: { Title: `Compte rendu ${report.mission.reference}`, Author: INSTITUTION_NAME },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolvePdf(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fmt = (v: string | null) => (v ? formatDateTimeDouala(v) : '-');
    const line = (label: string, value: string) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(GRAY).text(safe(label), { continued: true });
      doc
        .font('Helvetica')
        .fillColor('black')
        .text(`  ${safe(value)}`);
    };
    const heading = (t: string) => {
      doc
        .moveDown(0.6)
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor(BLUE)
        .text(safe(t))
        .moveDown(0.2);
    };

    if (meta.demo) {
      doc.rect(0, 0, doc.page.width, 22).fill('#F2D500');
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(BLUE)
        .text(DEMO_BANNER_TEXT, 0, 7, { align: 'center' });
      doc.moveDown(1);
    }
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(GRAY)
      .text(`${INSTITUTION_NAME} - ${PRODUCT_NAME}`, 48, 40);
    doc
      .moveDown(0.4)
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor(BLUE)
      .text(safe(`Compte rendu de visite - ${report.form.name}`));
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('black')
      .text(safe(`${report.mission.reference} - ${report.mission.title}`));

    heading('Mission');
    line('Agence :', report.mission.agency.name);
    line('Cible :', report.mission.targetLabel);
    line('Agent :', `${report.author.name} (${report.author.employeeCode})`);
    line('Formulaire :', `${report.form.code} version ${report.form.version}`);
    line('Statut du rapport :', report.status === 'SUBMITTED' ? 'Soumis (fige)' : 'Brouillon');

    heading('Horodatages (heure de Douala)');
    line('Debut de visite (terminal) :', fmt(report.timestamps.visitStartedAtDevice));
    line('Fin de visite (terminal) :', fmt(report.timestamps.visitEndedAtDevice));
    line('Saisie du rapport (terminal) :', fmt(report.timestamps.recordedAtDevice));
    line('Reception par le serveur :', fmt(report.timestamps.receivedAtServer));
    line('Synchronisation :', fmt(report.timestamps.syncedAtServer));
    line('Saisie hors connexion :', report.offline ? 'Oui' : 'Non');

    heading('Coherence GPS et temporelle');
    if (report.coherence) {
      line('Statut :', COHERENCE_LABELS[report.coherence.status]);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('black')
        .text(safe(report.coherence.explanation ?? ''));
    } else {
      doc.font('Helvetica').fontSize(9).text('Non evaluee (rapport non soumis).');
    }

    const fields = (report.form.definition as { fields: FormField[] }).fields;
    let section = '';
    for (const f of fields) {
      const value = report.payload[f.code];
      if (f.showIf && report.payload[f.showIf.field] !== f.showIf.equals) continue;
      if (f.section !== section) {
        section = f.section;
        heading(section);
      }
      line(`${f.label} :`, display(f, value));
    }

    if (report.addenda.length > 0) {
      heading('Addenda (corrections posterieures a la soumission)');
      for (const a of report.addenda) {
        line(`${fmt(a.createdAt)} - ${a.author} :`, a.reason);
        for (const [k, v] of Object.entries(a.changes)) {
          const f = fields.find((x) => x.code === k);
          doc
            .font('Helvetica')
            .fontSize(9)
            .text(safe(`    ${f?.label ?? k} : ${f ? display(f, v) : String(v)}`));
        }
      }
    }

    heading('Integrite');
    line('Empreinte SHA-256 :', report.immutableHash ?? '-');
    line(
      'Empreinte verifiee :',
      report.hashVerified === null ? '-' : report.hashVerified ? 'Oui' : 'NON - a signaler',
    );
    line('Photos jointes :', String(report.evidence.length));

    doc
      .moveDown(1)
      .font('Helvetica')
      .fontSize(8)
      .fillColor(GRAY)
      .text(
        safe(
          `Document produit le ${formatDateTimeDouala(new Date())} par ${meta.exportedBy}. Source : base ${PRODUCT_NAME}. Ce document ne constitue ni une preuve de paiement ni une decision de credit.`,
        ),
      );
    doc.end();
  });
}
