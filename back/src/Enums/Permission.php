<?php

namespace App\Enums;

use Symfony\Component\HttpFoundation\Request;

/**
 * Fonctionnalités qu'un administrateur peut octroyer ou retirer à un compte, action par action.
 * Chaque permission protège les routes d'écriture listées dans routes() (ou, pour les routes
 * partagées entre plusieurs actions, celles choisies par forRequest()).
 * Les administrateurs globaux disposent toujours de toutes les permissions.
 *
 * Les droits enregistrés avant ce découpage (anciens codes regroupés : LISTES_GERER, GROUPES_MODIFIER,
 * JOURNEES, COACHS_JURYS…) sont traduits par fromCodes() ; les droits enregistrés depuis portent le
 * repère FORMAT pour ne pas être retraduits.
 */
enum Permission: string
{
    // Projets
    case LISTES_GENERER = 'LISTES_GENERER';
    case LISTES_REGENERER = 'LISTES_REGENERER';
    case LISTES_IMPORTER = 'LISTES_IMPORTER';
    case LISTES_RENOMMER = 'LISTES_RENOMMER';
    case LISTES_VERROUILLER = 'LISTES_VERROUILLER';
    case LISTES_ARCHIVER = 'LISTES_ARCHIVER';
    case LISTES_SUPPRIMER = 'LISTES_SUPPRIMER';
    case LISTES_DEPLACER = 'LISTES_DEPLACER';
    // Groupes
    case MEMBRES_AJOUTER = 'MEMBRES_AJOUTER';
    case MEMBRES_RETIRER = 'MEMBRES_RETIRER';
    case ETUDIANTS_TRANSFERER = 'ETUDIANTS_TRANSFERER';
    case COACHS_AFFECTER = 'COACHS_AFFECTER';
    case COACHS_CHANGER = 'COACHS_CHANGER';
    case THEMATIQUES = 'THEMATIQUES';
    // Journées
    case JOURNEES_AJOUTER = 'JOURNEES_AJOUTER';
    case JOURNEES_DATE = 'JOURNEES_DATE';
    case JOURNEES_SUPPRIMER = 'JOURNEES_SUPPRIMER';
    case ABSENCES = 'ABSENCES';
    case POINTAGE = 'POINTAGE';
    case ROTATION = 'ROTATION';
    // Évaluation
    case NOTES = 'NOTES';
    case FINALISTES = 'FINALISTES';
    case JURYS = 'JURYS';

    /** Repère ajouté aux droits enregistrés depuis le découpage par action. */
    public const FORMAT = '_PAR_ACTION';

    /** Anciens codes regroupés → droits par action qui les remplacent. */
    public const ANCIENS = [
        'LISTES_GENERER' => ['LISTES_GENERER', 'LISTES_REGENERER'],
        'LISTES_GERER' => ['LISTES_RENOMMER', 'LISTES_VERROUILLER', 'LISTES_ARCHIVER', 'LISTES_SUPPRIMER', 'LISTES_DEPLACER'],
        'GROUPES_MODIFIER' => ['MEMBRES_AJOUTER', 'MEMBRES_RETIRER'],
        'COACHS_JURYS' => ['COACHS_AFFECTER', 'COACHS_CHANGER', 'JURYS'],
        'JOURNEES' => ['JOURNEES_AJOUTER', 'JOURNEES_DATE', 'JOURNEES_SUPPRIMER'],
        'ABSENCES' => ['ABSENCES', 'POINTAGE', 'ROTATION'],
    ];

    public function label(): string
    {
        return match ($this) {
            self::LISTES_GENERER => 'Générer des groupes',
            self::LISTES_REGENERER => 'Régénérer les groupes d’un projet',
            self::LISTES_IMPORTER => 'Importer des groupes existants',
            self::LISTES_RENOMMER => 'Renommer un projet',
            self::LISTES_VERROUILLER => 'Verrouiller / déverrouiller un projet',
            self::LISTES_ARCHIVER => 'Archiver / restaurer un projet',
            self::LISTES_SUPPRIMER => 'Supprimer un projet',
            self::LISTES_DEPLACER => 'Déplacer un projet vers une autre organisation',
            self::MEMBRES_AJOUTER => 'Ajouter un membre à un groupe',
            self::MEMBRES_RETIRER => 'Retirer un membre d’un groupe',
            self::ETUDIANTS_TRANSFERER => 'Déplacer un membre vers un autre groupe',
            self::COACHS_AFFECTER => 'Affecter les coachs et les salles',
            self::COACHS_CHANGER => 'Changer ou remplacer un coach',
            self::THEMATIQUES => 'Attribuer les thématiques',
            self::JOURNEES_AJOUTER => 'Ajouter une journée',
            self::JOURNEES_DATE => 'Changer la date d’une journée',
            self::JOURNEES_SUPPRIMER => 'Supprimer une journée',
            self::ABSENCES => 'Faire l’appel (absences)',
            self::POINTAGE => 'Pointer sa présence',
            self::ROTATION => 'Rotation des séances',
            self::NOTES => 'Saisir les notes',
            self::FINALISTES => 'Retenir les finalistes',
            self::JURYS => 'Composer les jurys et le jury final',
        };
    }

    public function groupe(): string
    {
        return match ($this) {
            self::LISTES_GENERER, self::LISTES_REGENERER, self::LISTES_IMPORTER, self::LISTES_RENOMMER,
            self::LISTES_VERROUILLER, self::LISTES_ARCHIVER, self::LISTES_SUPPRIMER, self::LISTES_DEPLACER => 'Projets',
            self::MEMBRES_AJOUTER, self::MEMBRES_RETIRER, self::ETUDIANTS_TRANSFERER, self::COACHS_AFFECTER,
            self::COACHS_CHANGER, self::THEMATIQUES => 'Groupes',
            self::JOURNEES_AJOUTER, self::JOURNEES_DATE, self::JOURNEES_SUPPRIMER, self::ABSENCES,
            self::POINTAGE, self::ROTATION => 'Journées',
            self::NOTES, self::FINALISTES, self::JURYS => 'Évaluation',
        };
    }

    /** @return list<string> Noms des routes Symfony protégées par cette permission. */
    public function routes(): array
    {
        return match ($this) {
            self::LISTES_GENERER => ['api_create_groupe'],
            self::LISTES_REGENERER => ['api_recreate_groupe'],
            self::LISTES_IMPORTER => ['api_create_groupe_import'],
            // api_liste_modif : répartie selon l'action demandée (voir forRequest).
            self::LISTES_RENOMMER, self::LISTES_VERROUILLER, self::LISTES_ARCHIVER => [],
            self::LISTES_SUPPRIMER => ['api_liste_delete'],
            self::LISTES_DEPLACER => ['api_liste_transfer'],
            self::MEMBRES_AJOUTER => ['api_etudiant_to_liste'],
            self::MEMBRES_RETIRER => ['api_etudiant_delete'],
            self::ETUDIANTS_TRANSFERER => ['api_etudiant_transfer'],
            self::COACHS_AFFECTER => ['api_assign_coach', 'api_ajouter_coach_salle'],
            self::COACHS_CHANGER => ['api_change_groupe_coach', 'api_remplacer_coach'],
            self::THEMATIQUES => ['api_assign_theme'],
            self::JOURNEES_AJOUTER => ['app_add_jour'],
            self::JOURNEES_DATE => ['api_jour_date'],
            self::JOURNEES_SUPPRIMER => ['api_jour_modif'],
            self::ABSENCES => ['app_mark_absence'],
            self::POINTAGE => ['api_jour_pointage'],
            self::ROTATION => ['api_rotation_enregistrer', 'api_rotation_supprimer'],
            self::NOTES => ['app_notes'],
            // Le jury final vide est créé à la première ouverture de l'étape Finalistes.
            self::FINALISTES => ['api_final_jury', 'api_finalistes'],
            self::JURYS => ['api_coach_transfer', 'api_remove_coach'],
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

    /** Permission exigée par une requête : la route, et pour liste-modif l'action demandée. */
    public static function forRequest(?string $route, Request $request): ?self
    {
        if ($route === 'api_liste_modif') {
            if (trim($request->query->getString('keyword', '')) !== '') {
                return self::LISTES_RENOMMER;
            }
            return in_array($request->query->getString('motif', ''), ['verr', 'deverr'], true) ? self::LISTES_VERROUILLER : self::LISTES_ARCHIVER;
        }
        return self::forRoute($route);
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
            return [self::ABSENCES, self::POINTAGE, self::ROTATION, self::NOTES, self::FINALISTES];
        }
        return [];
    }

    /**
     * Droits enregistrés → permissions. Codes inconnus ignorés, doublons retirés, ordre du catalogue.
     * Sans le repère FORMAT, les anciens codes regroupés sont traduits en droits par action.
     *
     * @return list<self>
     */
    public static function fromCodes(array $codes): array
    {
        if (!in_array(self::FORMAT, $codes, true)) {
            $traduits = [];
            foreach ($codes as $code) {
                foreach (is_string($code) ? (self::ANCIENS[$code] ?? [$code]) : [] as $nouveau) {
                    $traduits[] = $nouveau;
                }
            }
            $codes = $traduits;
        }
        return array_values(array_filter(self::cases(), static fn (self $p) => in_array($p->value, $codes, true)));
    }

    /** Permissions → codes à enregistrer (avec le repère FORMAT). @param list<self> $permissions @return list<string> */
    public static function toCodes(array $permissions): array
    {
        $codes = array_map(static fn (self $p) => $p->value, array_values(array_filter(self::cases(), static fn (self $p) => in_array($p, $permissions, true))));
        $codes[] = self::FORMAT;
        return $codes;
    }
}
