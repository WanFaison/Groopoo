import * as XLSX from 'xlsx';
import { normalizeStudentDraft, parseGroupWorkbook } from './group-import';

const headers = ['Matricule', 'Nom', 'Prénom', 'Sexe', 'Classe', 'Niveau', 'Filière'];
const student = (id: string | number, classe = 'L2-GLRS') => [id, 'Doe', 'Jane', 'Féminin', classe, 'Licence 2', 'GLRS'];

function workbook(rows: unknown[][]): XLSX.WorkBook {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Étudiants');
  // Use an actual XLSX round trip, including formatted numeric cells.
  return XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
}

describe('Excel group import', () => {
  it('keeps the optional accented nationality column through parsing and draft conversion', () => {
    const result = parseGroupWorkbook(workbook([[...headers, 'Nationalité'], [...student('ETD-1'), ' Sénégalaise ']]));
    expect(result.groups[0].etudiants[0].nationalite).toBe('Sénégalaise');
    expect(normalizeStudentDraft(result.groups[0].etudiants)[0].Nationalite).toBe('Sénégalaise');
  });

  it('accepts missing or empty nationality in old and new workbooks', () => {
    const old = parseGroupWorkbook(workbook([headers, student('ETD-1')]));
    expect(old.groups[0].etudiants[0].nationalite).toBeUndefined();
    const empty = parseGroupWorkbook(workbook([[...headers, 'Nationalité'], [...student('ETD-1'), '']]));
    expect(empty.groups[0].etudiants[0].nationalite).toBe('');
  });

  it('accepts the optional nationality heading from the template, filled or empty', () => {
    const result = parseGroupWorkbook(workbook([[...headers, 'Nationalité (facultative)'], [...student('ETD-1'), 'Sénégalaise'], [...student('ETD-2'), '']]));
    expect(result.groups[0].etudiants[0].nationalite).toBe('Sénégalaise');
    expect(result.groups[0].etudiants[1].nationalite).toBe('');
    expect(normalizeStudentDraft([{...normalizeStudentDraft(result.groups[0].etudiants)[0], 'Nationalité (facultative)': 'Camerounaise'}])[0].Nationalite).toBe('Camerounaise');
  });

  it('rejects nationality longer than the database field', () => {
    expect(() => parseGroupWorkbook(workbook([[...headers, 'Nationalité'], [...student('1'), 'a'.repeat(61)]]))).toThrowError(/Ligne 2.*nationalité/);
  });
  it('reads the coach and optional room written after each « L2 - Groupe » heading', () => {
    const fullHeaders = [...headers, 'Nationalité (facultative)'];
    const result = parseGroupWorkbook(workbook([
      ['L2 - Groupe 31', 0, 'NDINGA Christ-Ferly'], fullHeaders, student('ISM2526/DK-20164'), student('ISM2526/DK-10253'),
      ['L3 - Groupe 19', '12', 'HOUNSOU Agossi Damienne', 'Salle 4'], fullHeaders, student('ISM2425/DK-10412', 'LG3-ORGA'),
      ['Groupe 7', 0], headers, student('ETD-9'),
    ]));
    expect(result.groups.map(g => [g.groupName, g.groupNote, g.coach, g.salle, g.etudiants.length])).toEqual([
      ['L2 - Groupe 31', 0, 'NDINGA Christ-Ferly', undefined, 2],
      ['L3 - Groupe 19', 12, 'HOUNSOU Agossi Damienne', 'Salle 4', 1],
      ['Groupe 7', 0, undefined, undefined, 1],
    ]);
  });

  it('reads the optional absences column after the nationality', () => {
    const fullHeaders = [...headers, 'Nationalité (facultative)', 'Absences (facultatif)'];
    const result = parseGroupWorkbook(workbook([['Groupe 1', 12], fullHeaders, [...student('ETD-1'), 'Sénégalaise', 3], [...student('ETD-2'), '', '']]));
    expect(result.groups[0].etudiants.map(e => e.absences)).toEqual([3, undefined]);
    expect(() => parseGroupWorkbook(workbook([fullHeaders, [...student('ETD-3'), '', '1,5']]))).toThrowError(/Ligne 2 : absences invalides/);
  });

  it('rejects a room given without a coach', () => {
    expect(() => parseGroupWorkbook(workbook([['Groupe 1', 0, '', 'Salle 4'], headers, student('ETD-1')]))).toThrowError(/Ligne 1.*salle.*sans coach/);
  });

  it('reads the model with headings and numeric matricules', () => {
    const result = parseGroupWorkbook(workbook([['Groupe 1', 17], headers, student(123), ['Groupe 2', '15,5'], headers, student('ETD-2')]));
    expect(result.groups.length).toBe(2);
    expect(result.groups[0].etudiants[0].matricule).toBe('123');
    expect(result.groups[1].groupNote).toBe(15.5);
  });

  it('ignores instructions and column headings in the old template', () => {
    const result = parseGroupWorkbook(workbook([['Group n', '*entrez la note du groupe ici'], headers, [], ['Group 1', 17], student('ETD-1')]));
    expect(result.groups.length).toBe(1);
    expect(result.groups[0].etudiants.length).toBe(1);
  });

  it('groups a flat student list by class and marks this behavior for the preview', () => {
    const result = parseGroupWorkbook(workbook([headers, student('1'), student('2'), student('3', 'L2-CDSD')]));
    expect(result.groupedByClass).toBeTrue();
    expect(result.groups.map(group => group.etudiants.length)).toEqual([2, 1]);
  });

  it('uses explicit group and note columns in a table', () => {
    const result = parseGroupWorkbook(workbook([[...headers, 'Groupe', 'Note'], [...student('1'), 'Équipe A', 12], [...student('2'), 'Équipe B', 14]]));
    expect(result.groups.map(group => group.groupName)).toEqual(['Équipe A', 'Équipe B']);
    expect(result.groups[1].groupNote).toBe(14);
    expect(result.groupedByClass).toBeFalse();
  });

  it('reports the row and missing field', () => {
    expect(() => parseGroupWorkbook(workbook([headers, ['1', 'Doe']]))).toThrowError(/Ligne 2.*prenom/);
  });

  it('rejects duplicate matricules', () => {
    expect(() => parseGroupWorkbook(workbook([headers, student('1'), student('1')]))).toThrowError(/Ligne 3.*plusieurs fois/);
  });

  it('rejects invalid notes instead of sending them to the API', () => {
    expect(() => parseGroupWorkbook(workbook([['Groupe 1', 21], headers, student('1')]))).toThrowError(/Ligne 1.*0 et 20/);
  });
});
