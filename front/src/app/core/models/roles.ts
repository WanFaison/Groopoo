/** Rôles standard, dans l'ordre du champ « Profil ». profil : valeur attendue par /api/add-user. */
export const ROLES_STANDARD: { code: string; profil: string; libelle: string }[] = [
  { code: 'ROLE_COACH', profil: 'COACH', libelle: 'Coach' },
  { code: 'ROLE_ECOLE_ADMIN', profil: 'ECOLE_ADMIN', libelle: 'Responsable d’école' },
  { code: 'ROLE_VISITEUR', profil: 'VISITEUR', libelle: 'Visiteur' },
  { code: 'ROLE_ADMIN', profil: 'ADMIN', libelle: 'Administrateur' },
];

export function estRolePerso(code?: string | null): boolean {
  return !!code && code.startsWith('ROLE_PERSO_');
}

/** Libellé d'un rôle : standard, ou rôle personnalisé connu (sinon « Rôle personnalisé »). */
export function libelleRole(code: string | null | undefined, persos: { role: string; libelle: string }[] = []): string {
  if (!code) return 'Sans profil';
  const std = ROLES_STANDARD.find(r => r.code === code);
  if (std) return std.libelle;
  if (code === 'ROLE_PRE_ADMIN') return 'Administrateur (pré-compte)';
  return persos.find(p => p.role === code)?.libelle ?? (estRolePerso(code) ? 'Rôle personnalisé' : code);
}

/** Profils qui exigent au moins une école attribuée. */
export function exigeEcole(code: string): boolean {
  return code === 'ROLE_COACH' || code === 'ROLE_ECOLE_ADMIN' || estRolePerso(code);
}
