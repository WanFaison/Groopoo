<?php

namespace App\Service;

use App\Entity\Ecole;
use App\Entity\Etage;
use App\Entity\Salle;
use App\Entity\Theme;
use App\Entity\User;
use App\Enums\Role;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * Périmètre du Responsable d'école : ce qu'il peut voir et gérer dans SES organisations
 * (étages, salles, thématiques, comptes coach et visiteur). L'administrateur de la plateforme voit tout.
 */
final class Perimetre
{
    /** Profils qu'un Responsable d'école peut créer et gérer. */
    public const PROFILS_GERABLES = [Role::COACH, Role::VISITEUR];

    public function __construct(private ?AbonnementService $abonnements = null) {}

    public static function estAdmin(?User $u): bool
    {
        return $u instanceof User && $u->isGlobalAdmin();
    }

    public static function estResponsable(?User $u): bool
    {
        return $u instanceof User && !$u->isGlobalAdmin() && in_array(Role::ECOLE_ADMIN->value, $u->getRoles(), true);
    }

    /** @return list<int> identifiants des organisations du compte */
    public static function ecoleIds(User $u): array
    {
        return array_values(array_map(static fn (Ecole $e) => (int) $e->getId(), $u->getEcoles()->toArray()));
    }

    public static function dansSesEcoles(User $u, ?Ecole $ecole): bool
    {
        return $ecole !== null && in_array((int) $ecole->getId(), self::ecoleIds($u), true);
    }

    /**
     * Thématiques communes (sans organisation, d'avant ce découpage) : visibles par l'administrateur
     * et par les organisations historiques, pas par les organisations clientes (inscrites en libre-service).
     */
    public function voitThemesCommuns(User $u): bool
    {
        if (self::estAdmin($u)) return true;
        foreach ($u->getEcoles() as $e) {
            if (!$this->abonnements || !$this->abonnements->estCliente($e)) return true;
        }
        return false;
    }

    public function themeVisible(User $u, Theme $t): bool
    {
        return self::estAdmin($u) || self::dansSesEcoles($u, $t->getEcole()) || ($t->getEcole() === null && $this->voitThemesCommuns($u));
    }

    /** Les thématiques communes ne sont modifiables que par l'administrateur. */
    public static function themeModifiable(User $u, Theme $t): bool
    {
        return self::estAdmin($u) || (self::estResponsable($u) && self::dansSesEcoles($u, $t->getEcole()));
    }

    /** Étage, salle ou thématique d'une organisation du Responsable. */
    public static function parametreModifiable(User $u, object $e): bool
    {
        if (self::estAdmin($u)) return true;
        if (!self::estResponsable($u)) return false;
        return match (true) {
            $e instanceof Etage => self::dansSesEcoles($u, $e->getEcole()),
            $e instanceof Salle => self::dansSesEcoles($u, $e->getEtage()?->getEcole()),
            $e instanceof Theme => self::themeModifiable($u, $e),
            default => false,
        };
    }

    /** Compte coach ou visiteur d'une organisation du Responsable (jamais un administrateur ni un autre responsable). */
    public static function compteGerable(User $acteur, User $cible): bool
    {
        if (self::estAdmin($acteur)) return true;
        if (!self::estResponsable($acteur) || $cible->isGlobalAdmin() || $cible->getId() === $acteur->getId()) return false;
        $roles = $cible->getRoles();
        $profilPermis = false;
        foreach (self::PROFILS_GERABLES as $r) {
            if (in_array($r->value, $roles, true)) $profilPermis = true;
        }
        if (!$profilPermis || in_array(Role::ECOLE_ADMIN->value, $roles, true)) return false;
        foreach ($cible->getEcoles() as $e) {
            if (self::dansSesEcoles($acteur, $e)) return true;
        }
        return false;
    }

    public static function exiger(bool $permis, string $message = 'Action réservée à l’administrateur ou au responsable de cette organisation.'): void
    {
        if (!$permis) throw new AccessDeniedHttpException($message);
    }
}
