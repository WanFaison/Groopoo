export type PermissionDef = {
    code: string,
    label: string,
    groupe: string
}

export type PermissionCatalogue = {
    permissions: PermissionDef[],
    /** Droits par défaut de chaque rôle (ROLE_ECOLE_ADMIN, ROLE_COACH, ROLE_VISITEUR). */
    defaults: Record<string, string[]>
}

/** Droits de tous les comptes d'un rôle. */
export type RolePermissions = {
    /** Code : ROLE_COACH… ou ROLE_PERSO_<n> pour un rôle personnalisé. */
    role: string,
    libelle: string,
    /** Rôle personnalisé (créé dans Rôles & permissions). */
    perso: boolean,
    description?: string | null,
    /** Rôle de départ d'un rôle personnalisé (null : aucun droit). */
    modele?: string | null,
    /** Comptes (actifs ou archivés) qui ont ce rôle. */
    utilisateurs: number,
    /** Vrai si l'administrateur a modifié les droits d'origine du rôle. */
    personnalise: boolean,
    permissions: string[],
    /** Droits d'origine (avant toute modification). */
    origine: string[],
    /** Comptes de ce rôle qui ont des droits personnalisés (exceptions) et ne suivent donc pas le rôle. */
    exceptions: number
}

export type UserPermissions = {
    id: number,
    username: string,
    noms: string,
    email: string | null,
    role: string | null,
    admin: boolean,
    /** Faux : le compte suit les droits par défaut de son rôle. */
    personnalise: boolean,
    permissions: string[]
}
