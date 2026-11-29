export type SalleModel = {
    id: number,
    libelle: string,
    ecole: string,
    etage: string,
    /** Paramètres > Lieux : identifiant de l'étage (get-salle). */
    etageId?: number | null
}