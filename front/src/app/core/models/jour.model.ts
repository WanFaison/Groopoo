/** Pointage d'une journée : un signalement par compte (chaque coach pour ses groupes). */
export type JourPointage = {
    moi: { pointee: boolean, le: string | null },
    /** Coachs ayant des groupes dans la liste. */
    attendus: number,
    /** Parmi eux, ceux qui ont pointé. */
    faits: number,
    pointes: { id?: number, nom: string, le: string, coach: boolean }[]
}

export type JourModel = {
    id: number,
    libelle: string,
    date: string,
    pointage?: JourPointage
}
