import * as XLSX from 'xlsx';

/** Rubriques de « Base de données » importables depuis Excel. */
export type ReferentielKind = 'annee' | 'ecole' | 'theme' | 'etage' | 'salle';

export interface ReferentielRow {
  line: number;
  libelle: string;
  organisation?: string;
  etage?: string;
}

export interface ReferentielImportResult {
  created: number;
  skipped: number;
  etagesCreated: number;
  skippedLabels: string[];
}

type Column = { key: keyof ReferentielRow; header: string; aliases: string[] };

const ORGANISATION: Column = { key: 'organisation', header: 'Organisation (N° ou nom)', aliases: ['organisation', 'organisationnounom', 'ecole', 'numero', 'no', 'id'] };

/** Colonnes attendues, exemples du modèle et libellés de chaque rubrique. */
export const REFERENTIELS: Record<ReferentielKind, { title: string; plural: string; columns: Column[]; examples: string[][] }> = {
  annee: {
    title: 'années', plural: 'année(s)',
    columns: [{ key: 'libelle', header: 'Année', aliases: ['annee', 'annees', 'libelle'] }],
    examples: [['2026-2027'], ['2027-2028']],
  },
  ecole: {
    title: 'organisations', plural: 'organisation(s)',
    columns: [{ key: 'libelle', header: 'Organisation', aliases: ['organisation', 'organisations', 'ecole', 'nom', 'libelle'] }],
    examples: [],
  },
  theme: {
    title: 'thématiques', plural: 'thématique(s)',
    columns: [{ key: 'libelle', header: 'Thématique', aliases: ['thematique', 'thematiques', 'theme', 'themes', 'libelle'] }],
    examples: [],
  },
  etage: {
    title: 'étages', plural: 'étage(s)',
    columns: [ORGANISATION, { key: 'libelle', header: 'Étage', aliases: ['etage', 'etages', 'libelle'] }],
    examples: [['6', 'Rez-de-chaussée'], ['6', '1er étage']],
  },
  salle: {
    title: 'salles', plural: 'salle(s)',
    columns: [ORGANISATION, { key: 'etage', header: 'Étage', aliases: ['etage', 'etages'] },
              { key: 'libelle', header: 'Salle', aliases: ['salle', 'salles', 'libelle'] }],
    examples: [['6', 'Rez-de-chaussée', 'Salle 1'], ['6', '1er étage', 'Salle 101']],
  },
};

export const REFERENTIEL_IMPORT_LIMIT = 500;

const text = (value: unknown): string => String(value ?? '').trim();
const normalize = (value: unknown): string => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Lit la première feuille : une ligne d'en-têtes puis une ligne par élément. */
export function parseReferentielWorkbook(kind: ReferentielKind, book: XLSX.WorkBook): ReferentielRow[] {
  const config = REFERENTIELS[kind];
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error('Le fichier ne contient aucune feuille.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
  let positions: Partial<Record<keyof ReferentielRow, number>> | undefined;
  const results: ReferentielRow[] = [];
  rows.forEach((row, index) => {
    const line = index + 1;
    if (row.every(cell => text(cell) === '')) return;
    if (!positions) {
      const headers = row.map(normalize);
      positions = {};
      for (const column of config.columns) {
        const at = headers.findIndex(header => column.aliases.includes(header));
        if (at < 0) throw new Error(`Ligne ${line} : colonne « ${column.header} » introuvable. Utilisez le modèle.`);
        positions[column.key] = at;
      }
      return;
    }
    if (results.length >= REFERENTIEL_IMPORT_LIMIT) throw new Error(`Importez au maximum ${REFERENTIEL_IMPORT_LIMIT} lignes par fichier.`);
    const item: ReferentielRow = { line, libelle: '' };
    for (const column of config.columns) {
      const value = text(row[positions[column.key]!]);
      if (!value) throw new Error(`Ligne ${line} : la colonne « ${column.header} » est vide.`);
      if (value.length > 100) throw new Error(`Ligne ${line} : « ${column.header} » dépasse 100 caractères.`);
      (item as unknown as Record<string, unknown>)[column.key] = value;
    }
    results.push(item);
  });
  if (!results.length) throw new Error(`Aucune ligne à importer sous les en-têtes.`);
  return results;
}

/** Modèle : feuille d'import, puis (si besoin) la liste des organisations avec leur N°, puis les instructions. */
export function referentielTemplate(kind: ReferentielKind, organisations: { id: number; libelle: string }[] = []): XLSX.WorkBook {
  const config = REFERENTIELS[kind];
  const book = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([config.columns.map(column => column.header), ...config.examples]);
  data['!cols'] = config.columns.map(() => ({ wch: 28 }));
  XLSX.utils.book_append_sheet(book, data, 'Import');
  const needsSchool = config.columns.some(column => column.key === 'organisation');
  if (needsSchool) {
    const ref = XLSX.utils.aoa_to_sheet([['N°', 'Organisation'], ...organisations.map(o => [o.id, o.libelle])]);
    ref['!cols'] = [{ wch: 8 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(book, ref, 'Organisations');
  }
  const help = [
    [`Importer des ${config.title}`], [''],
    ['Seule la première feuille (« Import ») est lue. Gardez la ligne d’en-têtes, puis une ligne par élément.'],
    ['Remplacez les exemples par vos données.'],
    ...(needsSchool ? [['Organisation : indiquez son N° (feuille « Organisations », ou colonne N° dans Base de données > Organisations) ou son nom exact.']] : []),
    ...(kind === 'salle' ? [['Étage : s’il n’existe pas encore dans l’organisation, il est créé automatiquement.']] : []),
    ['Les éléments déjà présents (sans tenir compte des majuscules ni des accents) sont ignorés, jamais modifiés.'],
    ['Si une ligne est invalide, rien n’est créé et les problèmes sont listés avec leur numéro de ligne.'],
    [`${REFERENTIEL_IMPORT_LIMIT} lignes maximum par fichier.`],
  ];
  const helpSheet = XLSX.utils.aoa_to_sheet(help);
  helpSheet['!cols'] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(book, helpSheet, 'Instructions');
  return book;
}
