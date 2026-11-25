export type CoachModel={
    id: number,
    nom: string,
    prenom: string,
    tel?: string,
    email?: string,
    etat?: string,
    ecole?: string,
    salles?: {id: number; libelle: string}[],
    /** Groupes déjà confiés à ce coach dans la liste. */
    nbGroupes?: number,
    ecoleId?: number
}
