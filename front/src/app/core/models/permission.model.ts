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
    role: string,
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
