import * as XLSX from 'xlsx';
import { parseReferentielWorkbook, referentielTemplate } from './referentiel-import';
import { parseUserWorkbook } from './user-import';

function workbook(rows: unknown[][]): XLSX.WorkBook {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Import');
  return XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
}

describe('Excel import of Base de données sections', () => {
  it('reads years with accented or plain headers and skips empty rows', () => {
    const rows = parseReferentielWorkbook('annee', workbook([['Année'], ['2026-2027'], [''], ['2027-2028']]));
    expect(rows).toEqual([{ line: 2, libelle: '2026-2027' }, { line: 4, libelle: '2027-2028' }]);
  });

  it('reads rooms with the organisation number, the floor and the room, in any column order', () => {
    const rows = parseReferentielWorkbook('salle', workbook([['Salle', 'Organisation (N° ou nom)', 'Etage'], ['Salle 101', 6, '1er étage']]));
    expect(rows).toEqual([{ line: 2, libelle: 'Salle 101', organisation: '6', etage: '1er étage' }]);
  });

  it('reports a missing column or an empty cell with its line', () => {
    expect(() => parseReferentielWorkbook('etage', workbook([['Étage'], ['RDC']]))).toThrowError(/colonne « Organisation/);
    expect(() => parseReferentielWorkbook('etage', workbook([['Organisation', 'Étage'], ['6', '']]))).toThrowError(/Ligne 2 : la colonne « Étage » est vide/);
  });

  it('builds a template whose first sheet is importable and lists organisation numbers', () => {
    const book = referentielTemplate('salle', [{ id: 6, libelle: 'Groupe ISM' }]);
    expect(book.SheetNames).toEqual(['Import', 'Organisations', 'Instructions']);
    expect(parseReferentielWorkbook('salle', book).length).toBe(2);
    expect(XLSX.utils.sheet_to_json<unknown[]>(book.Sheets['Organisations'], { header: 1 })[1]).toEqual([6, 'Groupe ISM']);
    expect(referentielTemplate('ecole').SheetNames).toEqual(['Import', 'Instructions']);
  });

  it('imports coaches without a Profil column and refuses other profiles', () => {
    const coaches = parseUserWorkbook(workbook([['Nom', 'Prénom', 'Email', 'Organisations'], ['NDINGA', 'Christ-Ferly', 'ferly@example.test', '6']]), { onlyCoach: true });
    expect(coaches[0].profil).toBe('COACH');
    expect(() => parseUserWorkbook(workbook([['Nom', 'Prénom', 'Email', 'Profil', 'Organisations'], ['A', 'B', 'a@example.test', 'Visiteur', '']]), { onlyCoach: true }))
      .toThrowError(/seuls des coachs/);
    expect(() => parseUserWorkbook(workbook([['Nom', 'Prénom', 'Email', 'Organisations'], ['A', 'B', 'a@example.test', '6']])))
      .toThrowError(/colonnes manquantes : profil/);
  });
});
