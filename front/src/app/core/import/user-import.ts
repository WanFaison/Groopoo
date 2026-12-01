import * as XLSX from 'xlsx';

export interface ImportedUser { line: number; nom: string; prenom: string; email: string; profil: string; organisations: string; telephone: string; }
export interface ImportedCredentials { nom: string; prenom: string; email: string; profil: string; username: string; initialPassword: string; }
export const USER_IMPORT_LIMIT = 200;
const normalize = (value: unknown) => String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function userProfileLabel(value: string): string {
  return ({ADMIN: 'Administrateur', ECOLE_ADMIN: 'Responsable d’école', COACH: 'Coach', VISITEUR: 'Visiteur'} as Record<string,string>)[value.replace(/^ROLE_/, '')] || value;
}

/**
 * onlyCoach : import depuis Base de données > Coachs. La colonne Profil devient facultative (Coach par défaut)
 * et tout autre profil est refusé.
 */
/** orgFacultative : import d'un responsable d'école, le serveur rattache à son organisation les lignes sans organisation. */
export function parseUserWorkbook(book: XLSX.WorkBook, options: {onlyCoach?: boolean; orgFacultative?: boolean} = {}): ImportedUser[] {
  const name = book.SheetNames.find(name => normalize(name) === 'utilisateurs') || book.SheetNames[0];
  const sheet = book.Sheets[name];
  if (!sheet) throw new Error('Le fichier ne contient aucune feuille.');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, raw: false, defval: ''});
  const aliases: Record<string,string> = {adresseemail:'email', mail:'email', role:'profil', organisation:'organisations', organisationsfacultatif:'organisations', organisationfacultatif:'organisations', ecoles:'organisations', ecole:'organisations', telephonefacultatif:'telephone', tel:'telephone'};
  let columns: string[] | undefined;
  const results: ImportedUser[] = []; const emails = new Set<string>();
  rows.forEach((row, index) => {
    if (row.every(cell => String(cell ?? '').trim() === '')) return;
    const line = index + 1;
    if (!columns) {
      columns = row.map(cell => aliases[normalize(cell)] || normalize(cell));
      const missing = ['nom','prenom','email', ...(options.onlyCoach ? [] : ['profil'])].filter(field => !columns!.includes(field));
      if (missing.length) throw new Error(`Ligne ${line} : colonnes manquantes : ${missing.join(', ')}.`);
      return;
    }
    if (results.length >= USER_IMPORT_LIMIT) throw new Error('Importez au maximum 200 utilisateurs par fichier.');
    const values = Object.fromEntries(columns.map((column, i) => [column, String(row[i] ?? '').trim()]));
    if (options.onlyCoach && !values['profil']) values['profil'] = 'Coach';
    for (const [field, limit] of Object.entries({nom:50, prenom:50, email:60, profil:80})) {
      if (!values[field] || values[field].length > limit) throw new Error(`Ligne ${line} : champ ${field} vide ou trop long.`);
    }
    const email = values['email'].toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Ligne ${line} : adresse email invalide.`);
    if (emails.has(email)) throw new Error(`Ligne ${line} : email en double (${email}).`);
    const role = normalize(values['profil']);
    const profil = ['responsabledecole','responsableecole','ecoleadmin','roleecoleadmin'].includes(role) ? 'ECOLE_ADMIN'
      : ['coach','rolecoach'].includes(role) ? 'COACH' : ['visiteur','rolevisiteur'].includes(role) ? 'VISITEUR' : '';
    if (!profil) throw new Error(`Ligne ${line} : choisissez Responsable d’école, Coach ou Visiteur.`);
    if (options.onlyCoach && profil !== 'COACH') throw new Error(`Ligne ${line} : seuls des coachs peuvent être importés ici. Utilisez Utilisateurs > Importer Excel pour les autres profils.`);
    const organisations = values['organisations'] || '';
    if (profil !== 'VISITEUR' && !organisations && !options.orgFacultative) throw new Error(`Ligne ${line} : une organisation est obligatoire pour ce profil.`);
    const telephone = values['telephone'] || '';
    if (telephone.length > 20) throw new Error(`Ligne ${line} : téléphone trop long (20 caractères maximum).`);
    emails.add(email);
    results.push({line, nom: values['nom'], prenom: values['prenom'], email, profil, organisations, telephone});
  });
  if (!results.length) throw new Error('Aucun utilisateur à importer.');
  return results;
}
