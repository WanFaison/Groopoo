<?php

namespace App\Service;

/** Libellés lisibles des actions de l'API pour le monitoring. */
final class AuditLabels
{
    private const LABELS = [
        'api_login' => 'Connexion',
        'api_demande_devis' => 'Demande de devis (page publique)',
        'api_mot_de_passe_oublie' => 'Mot de passe oublié',
        'api_inscription' => 'Inscription (nouveau client)',
        'api_commande_creer' => 'Commande d’un Pass Projet',
        'api_commande_declarer' => 'Paiement déclaré',
        'api_monitoring_commande_valider' => 'Paiement validé',
        'api_monitoring_commande_refuser' => 'Paiement refusé',
        'api_monitoring_abonnement_activer' => 'Offre activée',
        'api_reglages_paiement' => 'Réglages de paiement',
        'api_monitoring_devis_traitee' => 'Demande de devis traitée',
        'api_modif_user' => 'Modification de son profil',
        'api_add_user' => 'Création d’un utilisateur',
        'api_user_modif' => 'Archivage / suppression d’un utilisateur',
        'api_user_update' => 'Modification d’un utilisateur',
        'api_coach_update' => 'Modification d’un coach',
        'api_import_users' => 'Import d’utilisateurs',
        'api_reset_user_password' => 'Réinitialisation d’un mot de passe',
        'api_user_permissions_update' => 'Permissions d’un utilisateur',
        'api_role_permissions_update' => 'Permissions d’un rôle',
        'api_create_groupe' => 'Génération de groupes',
        'api_recreate_groupe' => 'Reformation des groupes',
        'api_create_groupe_import' => 'Import de groupes existants',
        'api_liste_modif' => 'Verrouillage / archivage / renommage d’un projet',
        'api_liste_delete' => 'Suppression d’un projet',
        'api_liste_transfer' => 'Transfert d’un projet',
        'api_etudiant_transfer' => 'Déplacement d’un membre',
        'api_etudiant_delete' => 'Retrait d’un membre',
        'api_etudiant_to_liste' => 'Ajout d’un membre',
        'api_etudiant_export' => 'Export de membres',
        'app_add_jour' => 'Ajout d’une journée',
        'api_jour_modif' => 'Suppression d’une journée',
        'api_jour_pointage' => 'Pointage d’une journée',
        'app_mark_absence' => 'Émargement',
        'app_notes' => 'Saisie des notes',
        'api_assign_coach' => 'Affectation des coachs',
        'api_change_groupe_coach' => 'Déplacement d’un groupe vers un autre coach',
        'api_remplacer_coach' => 'Remplacement du coach d’une salle',
        'api_ajouter_coach_salle' => 'Ajout d’un coach dans une salle',
        'api_coach_transfer' => 'Ajout d’un coach à un jury',
        'api_remove_coach' => 'Retrait d’un coach d’un jury',
        'api_assign_theme' => 'Attribution des thématiques',
        'api_final_jury' => 'Jury final',
        'api_finalistes' => 'Choix des finalistes',
        'api_import_referentiel' => 'Import dans Paramètres',
        'api_add_annee' => 'Ajout d’une année',
        'api_annee_modif' => 'Modification d’une année',
        'api_add_ecole' => 'Ajout d’une organisation',
        'api_ecole_modif' => 'Modification d’une organisation',
        'api_add_etage' => 'Ajout d’un étage',
        'api_etage_modif' => 'Modification d’un étage',
        'api_add_salle' => 'Ajout d’une salle',
        'api_salle_modif' => 'Modification d’une salle',
        'api_add_theme' => 'Ajout d’une thématique',
        'api_theme_modif' => 'Modification d’une thématique',
        'app_remove_empty_groups' => 'Nettoyage des groupes vides',
        'api_jour_date' => 'Changement de date d’une journée',
        'api_rotation_enregistrer' => 'Enregistrement d’une rotation',
        'api_rotation_supprimer' => 'Suppression d’une rotation',
        'api_parametre_supprimer' => 'Suppression d’un paramètre',
        'api_parametre_archiver' => 'Archivage d’un paramètre',
        'api_role_perso_creer' => 'Création d’un rôle',
        'api_role_perso_modifier' => 'Renommage d’un rôle',
        'api_role_perso_dupliquer' => 'Duplication d’un rôle',
        'api_role_perso_supprimer' => 'Suppression d’un rôle',
    ];

    public static function label(?string $route, string $method): string
    {
        return self::LABELS[$route ?? ''] ?? ($method === 'GET' ? 'Consultation' : 'Action').($route ? ' ('.$route.')' : '');
    }

    /** @return list<array{route: string, label: string}> actions connues, par ordre alphabétique (filtre « Action »). */
    public static function catalogue(): array
    {
        $out = [];
        foreach (self::LABELS as $route => $label) {
            $out[] = ['route' => $route, 'label' => $label];
        }
        usort($out, static fn ($a, $b) => strcoll($a['label'], $b['label']) ?: strcmp($a['label'], $b['label']));
        return $out;
    }

    /** Routes dont le libellé contient le texte cherché (filtre « action »). */
    public static function routesMatching(string $text): array
    {
        $needle = mb_strtolower(trim($text));
        return array_keys(array_filter(self::LABELS, static fn ($label, $route) =>
            str_contains(mb_strtolower($label), $needle) || str_contains($route, $needle), ARRAY_FILTER_USE_BOTH));
    }
}
