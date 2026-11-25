import { EtudiantJourModel, EtudiantModel } from "./etudiant.model"

export type GroupeModel = {
    id: number,
    libelle: string,
    liste: number,
    listeT: string,
    etudiants: EtudiantModel[],
    note: number,
    coach?: string,
    salle?: string,
    themeId?: number | null,
    theme?: string,
    /** Autres coachs de la même salle (salle partagée). */
    coachsSalle?: string[],
    /** Réponse légère (groupes-par-coach) : pas de membres, mais leur nombre et leurs niveaux. */
    coachId?: number | null,
    salleId?: number | null,
    nbMembres?: number,
    niveaux?: string[]
}

export type GroupeJourModel = {
    id: number,
    libelle: string,
    liste: number,
    listeT: string,
    etudiants: EtudiantJourModel[],
    note: number
}

export type GroupeReqModel = {
    id: number,
    libelle: string
}

export type GroupeFinalModel = {
    id: number,
    libelle: string,
    note?: number
    coach?: string | null
    theme?: string | null
    /** Jury du 1er tour. */
    jury?: string | null
    /** Coach, thématique ou jury selon la rubrique choisie. */
    rubrique?: string | null
    /** Retenu comme finaliste. */
    final?: boolean
}

/** Rubriques du classement au choix. */
export type ClassementRubrique = 'global' | 'coach' | 'theme' | 'jury' | 'final';
