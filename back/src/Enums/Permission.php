<?php

namespace App\Enums;

/**
 * Fonctionnalités qu'un administrateur peut octroyer ou retirer à un compte.
 * Chaque permission protège les routes d'écriture listées dans routes().
 * Les administrateurs globaux disposent toujours de toutes les permissions.
 */
enum Permission: string
{
    case LISTES_GENERER = 'LISTES_GENERER';
    case LISTES_IMPORTER = 'LISTES_IMPORTER';
    case LISTES_GERER = 'LISTES_GERER';
    case GROUPES_MODIFIER = 'GROUPES_MODIFIER';
    case ETUDIANTS_TRANSFERER = 'ETUDIANTS_TRANSFERER';
    case JOURNEES = 'JOURNEES';
    case ABSENCES = 'ABSENCES';
    case NOTES = 'NOTES';
    case COACHS_JURYS = 'COACHS_JURYS';
    case THEMATIQUES = 'THEMATIQUES';
    case FINALISTES = 'FINALISTES';

    public function label(): string
    {
        return match ($this) {
            self::LISTES_GENERER => 'Générer des groupes',
            self::LISTES_IMPORTER => 'Importer des groupes existants',
            self::LISTES_GERER => 'Verrouiller, renommer et archiver les projets',
            self::GROUPES_MODIFIER => 'Ajouter ou retirer des membres d’un groupe',
            self::ETUDIANTS_TRANSFERER => 'Déplacer un membre vers un autre groupe',
            self::JOURNEES => 'Gérer les journées',
            self::ABSENCES => 'Faire l’appel (absences)',
            self::NOTES => 'Saisir les notes',
            self::COACHS_JURYS => 'Affecter les coachs et les jurys',
            self::THEMATIQUES => 'Attribuer les thématiques',
            self::FINALISTES => 'Constituer le jury final',
        };
    }

    public function groupe(): string
    {
        return match ($this) {
            self::LISTES_GENERER, self::LISTES_IMPORTER, self::LISTES_GERER => 'Projets',
            self::GROUPES_MODIFIER, self::ETUDIANTS_TRANSFERER, self::COACHS_JURYS, self::THEMATIQUES => 'Groupes',
            self::JOURNEES, self::ABSENCES => 'Journées',
            self::NOTES, self::FINALISTES => 'Évaluation',
        };
    }

    /** @return list<string> Noms des routes Symfony protégées par cette permission. */
    public function routes(): array
    {
        return match ($this) {
            self::LISTES_GENERER => ['api_create_groupe', 'api_recreate_groupe'],
            self::LISTES_IMPORTER => ['api_create_groupe_import'],
            self::LISTES_GERER => ['api_liste_modif', 'api_liste_delete', 'api_liste_transfer'],
            self::GROUPES_MODIFIER => ['api_etudiant_delete', 'api_etudiant_to_liste'],
            self::ETUDIANTS_TRANSFERER => ['api_etudiant_transfer'],
            self::JOURNEES => ['app_add_jour', 'api_jour_modif', 'api_jour_date'],
            // La rotation des séances d'une journée suit le droit de faire l'appel (les coachs l'ont par défaut).
            self::ABSENCES => ['app_mark_absence', 'api_jour_pointage', 'api_rotation_enregistrer', 'api_rotation_supprimer'],
            self::NOTES => ['app_notes'],
            self::COACHS_JURYS => ['api_assign_coach', 'api_change_groupe_coach', 'api_coach_transfer', 'api_remove_coach', 'api_remplacer_coach', 'api_ajouter_coach_salle'],
            self::THEMATIQUES => ['api_assign_theme'],
            self::FINALISTES => ['api_final_jury', 'api_finalistes'],
        };
    }

    public static function forRoute(?string $route): ?self
    {
        foreach (self::cases() as $permission) {
            if (in_array($route, $permission->routes(), true)) {
                return $permission;
            }
        }
        return null;
    }

    /**
     * Droits appliqués tant que l'administrateur n'a pas personnalisé le compte.
     * Ils reprennent les accès existants de chaque rôle.
     *
     * @param list<string> $roles
     * @return list<self>
     */
    public static function defaultsFor(array $roles): array
    {
        if (in_array(Role::ADMIN->value, $roles, true) || in_array(Role::ECOLE_ADMIN->value, $roles, true)) {
            return self::cases();
        }
        if (in_array(Role::COACH->value, $roles, true)) {
            return [self::ABSENCES, self::NOTES, self::FINALISTES];
        }
        return [];
    }

    /** @return list<self> Codes inconnus ignorés, doublons retirés, ordre du catalogue. */
    public static function fromCodes(array $codes): array
    {
        return array_values(array_filter(self::cases(), static fn (self $p) => in_array($p->value, $codes, true)));
    }
}
