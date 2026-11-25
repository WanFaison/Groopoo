import * as XLSX from 'xlsx';
import { EtudiantCreateXlsx } from '../models/etudiant.model';

export interface ImportedStudent {
  matricule: string;
  nom: string;
  prenom: string;
  sexe: string;
  classe: string;
  niveau: string;
  filiere: string;
  nationalite?: string;
  /** Émargements manqués (colonne facultative « Absences »), 2 par journée. */
  absences?: number;
}

export interface ImportedGroup {
  groupName: string;
  groupNote: number;
  /** « NOM Prénom » d'un compte coach de l'école (3e cellule de la ligne du groupe). */
  coach?: string;
  /** Libellé d'une salle de l'école (4e cellule, facultative) ; sinon une salle libre est attribuée. */
  salle?: string;
  etudiants: ImportedStudent[];
}

export interface GroupImport {
  groups: ImportedGroup[];
  groupedByClass: boolean;
}

const fields = ['matricule', 'nom', 'prenom', 'sexe', 'classe', 'niveau', 'filiere'] as const;
const text = (value: unknown): string => String(value ?? '').trim();
const normalize = (value: unknown): string => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^nationalite(?:facultative|optionnelle)$/, 'nationalite');

/** Keep the creation API's field names, including for drafts saved with Excel headers. */
export function normalizeStudentDraft(rows: unknown): EtudiantCreateXlsx[] {
  if (!Array.isArray(rows)) throw new Error('Le brouillon des étudiants est illisible. Sélectionnez à nouveau le fichier Excel.');
  return rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`Étudiant ${index + 1} : données illisibles. Sélectionnez à nouveau le fichier Excel.`);
    }
    const values = Object.fromEntries(Object.entries(row).map(([key, value]) => [normalize(key), text(value)]));
    const names = ['Matricule', 'Nom', 'Prenom', 'Sexe', 'Classe', 'Niveau', 'Filiere'];
    if (!fields.every(field => field in values)) {
      throw new Error('Les colonnes du brouillon ne sont pas reconnues. Sélectionnez à nouveau le fichier Excel avec ses en-têtes.');
    }
    if ('nationalite' in values && Array.from(values['nationalite']).length > 60) throw new Error(`Étudiant ${index + 1} : la nationalité doit contenir au plus 60 caractères.`);
    return {
      ...Object.fromEntries(names.map(name => [name, values[normalize(name)]])),
      ...('nationalite' in values ? { Nationalite: values['nationalite'] } : {})
    } as unknown as EtudiantCreateXlsx;
  });
}

const draftLabels: Record<string, string> = { Matricule: 'matricule', Nom: 'nom', Prenom: 'prénom', Sexe: 'sexe', Classe: 'classe', Niveau: 'niveau', Filiere: 'filière' };

/** Étudiants auxquels il manque un champ obligatoire, ex. « ISM-001 : filière vide ». */
export function studentDraftProblems(students: EtudiantCreateXlsx[]): string[] {
  const problems: string[] = [];
  students.forEach((student, index) => {
    const row = student as unknown as Record<string, unknown>;
    const missing = Object.keys(draftLabels).filter(key => text(row[key]) === '');
    if (missing.length) problems.push(`${text(row['Matricule']) || 'Étudiant ' + (index + 1)} : ${missing.map(k => draftLabels[k]).join(', ')} vide(s)`);
  });
  return problems;
}

function note(value: unknown, row: number): number {
  const number = text(value) === '' ? 0 : Number(text(value).replace(',', '.'));
  if (!Number.isFinite(number) || number < 0 || number > 20) {
    throw new Error(`Ligne ${row} : la note du groupe doit être comprise entre 0 et 20.`);
  }
  return number;
}

/** Supports group blocks and student tables with an optional Groupe column. */
export function parseGroupWorkbook(workbook: XLSX.WorkBook): GroupImport {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('Le fichier ne contient aucune feuille.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
  const groups: ImportedGroup[] = [];
  const tableGroups = new Map<string, ImportedGroup>();
  const identifiers = new Set<string>();
  let columns: string[] | undefined;
  let current: ImportedGroup | undefined;
  let groupedByClass = false;

  rows.forEach((row, index) => {
    const line = index + 1;
    if (row.every(value => text(value) === '')) return;
    const aliases: Record<string, string> = { matricules: 'matricule', noms: 'nom', prenoms: 'prenom', genre: 'sexe', filieres: 'filiere', niveaux: 'niveau', groupes: 'groupe',
      absence: 'absences', absencesfacultatif: 'absences', absencesfacultatives: 'absences', nbabsences: 'absences', nombreabsences: 'absences', nombredabsences: 'absences', emargementsmanques: 'absences' };
    const headers = row.map(value => aliases[normalize(value)] ?? normalize(value));
    if (headers.includes('matricule') && headers.includes('nom')) {
      columns = headers;
      const missing = fields.filter(field => !columns!.includes(field));
      if (missing.length) throw new Error(`Ligne ${line} : colonnes manquantes : ${missing.join(', ')}.`);
      return;
    }
    // Ignore the instruction block from the old downloadable template.
    if (/^(group|groupe)\s+n$/i.test(text(row[0])) && text(row[1]).startsWith('*')) return;
    // « Groupe 12 » ou « L2 - Groupe 31 » ; puis note, coach et salle facultatifs.
    const groupHeader = /(^|[^a-z0-9])(group|groupe)\s+\S/i.test(text(row[0]));
    const blockLayout = !columns?.includes('groupe') && !columns?.includes('group');
    if (groupHeader && blockLayout && row.slice(4).every(value => text(value) === '')) {
      current = { groupName: text(row[0]), groupNote: note(row[1], line), etudiants: [] };
      const coach = text(row[2]);
      const salle = text(row[3]);
      if (salle && !coach) throw new Error(`Ligne ${line} : une salle est indiquée sans coach pour ${current.groupName}.`);
      if (coach) current.coach = coach;
      if (salle) current.salle = salle;
      groups.push(current);
      return;
    }
    if (!current && !columns) {
      throw new Error(`Ligne ${line} : en-têtes introuvables. Utilise le modèle ou une table avec les colonnes Matricule, Nom, Prénom, Sexe, Classe, Niveau et Filière.`);
    }
    const keys: readonly string[] = columns ?? [...fields, 'nationalite', 'absences'];
    const values = Object.fromEntries(keys.map((key, i) => [key, text(row[i])]));
    for (const field of fields) {
      if (!values[field]) throw new Error(`Ligne ${line} : le champ ${field} est vide.`);
    }
    const student = Object.fromEntries(fields.map(field => [field, values[field]])) as unknown as ImportedStudent;
    if ('nationalite' in values) {
      if (Array.from(values['nationalite']).length > 60) throw new Error(`Ligne ${line} : la nationalité doit contenir au plus 60 caractères.`);
      student.nationalite = values['nationalite'];
    }
    if (values['absences']) {
      const absences = Number(values['absences']);
      if (!Number.isInteger(absences) || absences < 0) throw new Error(`Ligne ${line} : absences invalides (nombre entier d’émargements manqués attendu).`);
      student.absences = absences;
    }
    let group = current;
    if (!group) {
      const explicitName = values['groupe'] || values['group'];
      if ((keys.includes('groupe') || keys.includes('group')) && !explicitName) {
        throw new Error(`Ligne ${line} : le nom du groupe est vide.`);
      }
      const name = explicitName || `Groupe ${student.classe}`;
      groupedByClass ||= !explicitName;
      const groupNote = note(values['note'] ?? values['notegroupe'], line);
      group = tableGroups.get(name);
      if (!group) {
        group = { groupName: name, groupNote, etudiants: [] };
        tableGroups.set(name, group);
        groups.push(group);
      } else if (group.groupNote !== groupNote) {
        throw new Error(`Ligne ${line} : plusieurs notes différentes pour le groupe ${name}.`);
      }
    }
    if (identifiers.has(student.matricule)) {
      throw new Error(`Ligne ${line} : le matricule ${student.matricule} apparaît plusieurs fois.`);
    }
    identifiers.add(student.matricule);
    group.etudiants.push(student);
  });
  if (!groups.length) throw new Error('Aucun étudiant à importer dans la première feuille.');
  const empty = groups.find(group => !group.etudiants.length);
  if (empty) throw new Error(`Le groupe ${empty.groupName} ne contient aucun étudiant.`);
  return { groups, groupedByClass };
}
