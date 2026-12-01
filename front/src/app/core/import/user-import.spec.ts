import * as XLSX from 'xlsx';
import { parseUserWorkbook } from './user-import';
const headers = ['Nom','Prénom','Email','Profil','Organisations','Téléphone (facultatif)'];
const student = (email='jane@example.test', profil='Coach', organisations='1') => ['Doe','Jane',email,profil,organisations,''];
function workbook(rows: unknown[][]): XLSX.WorkBook {
  const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Utilisateurs');
  return XLSX.read(XLSX.write(book, {type:'array', bookType:'xlsx'}), {type:'array'});
}
describe('User Excel import', () => {
  it('reads all three profiles and optional phones', () => {
    const rows=parseUserWorkbook(workbook([headers,student('a@example.test','Responsable d’école','1;2'),student('b@example.test'),student('c@example.test','Visiteur','')]));
    expect(rows.map(row=>row.profil)).toEqual(['ECOLE_ADMIN','COACH','VISITEUR']);
    expect(rows[0].organisations).toBe('1;2'); expect(rows[2].telephone).toBe('');
  });
  it('accepts missing optional organisation and telephone columns for a visitor', () => {
    const rows=parseUserWorkbook(workbook([headers.slice(0,4),student('v@example.test','Visiteur').slice(0,4)]));
    expect(rows[0].organisations).toBe(''); expect(rows[0].telephone).toBe('');
  });
  it('rejects admin and unknown profiles', () => {
    for (const role of ['Admin','ROLE_ADMIN','Autre']) expect(()=>parseUserWorkbook(workbook([headers,student('a@example.test',role)]))).toThrowError(/Ligne 2.*profil|Ligne 2.*choisissez/);
  });
  it('requires organisations for coaches and school managers', () => {
    for (const role of ['Coach','Responsable d’école']) expect(()=>parseUserWorkbook(workbook([headers,student('a@example.test',role,'')]))).toThrowError(/organisation est obligatoire/);
  });
  it('lets a school manager leave the organisation empty (his own is used)', () => {
    expect(parseUserWorkbook(workbook([headers,student('a@example.test','Coach','')]), {orgFacultative: true})[0].organisations).toBe('');
  });
  it('reads the « Organisations (facultatif) » column of the school manager template', () => {
    const rows = [['Nom','Prénom','Email','Profil','Organisations (facultatif)'],['DIOP','Awa','awa@example.test','Coach','5']];
    expect(parseUserWorkbook(workbook(rows), {orgFacultative: true})[0].organisations).toBe('5');
  });
  it('detects duplicate emails ignoring case and reports the actual row', () => {
    expect(()=>parseUserWorkbook(workbook([headers,student(),[],student('JANE@example.test')]))).toThrowError(/Ligne 4.*double/);
  });
  it('rejects invalid emails and missing headers', () => {
    expect(()=>parseUserWorkbook(workbook([headers,student('invalid')]))).toThrowError(/email invalide/);
    expect(()=>parseUserWorkbook(workbook([['Nom','Email']]))).toThrowError(/colonnes manquantes/);
  });
  it('refuses an empty file and files larger than the batch limit', () => {
    expect(()=>parseUserWorkbook(workbook([headers]))).toThrowError(/Aucun utilisateur/);
    expect(()=>parseUserWorkbook(workbook([headers,...Array.from({length:201},(_,i)=>student(`user${i}@example.test`))]))).toThrowError(/maximum 200/);
  });
});
