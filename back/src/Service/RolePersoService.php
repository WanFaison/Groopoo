<?php

namespace App\Service;

use App\Entity\RolePerso;
use App\Entity\User;
use App\Enums\Permission;
use App\Enums\Role;
use App\Repository\RolePersoRepository;
use Doctrine\ORM\EntityManagerInterface;

/** Rôles personnalisés (§7.6) : création, renommage, duplication, suppression. */
final class RolePersoService
{
    /** Rôles dont les droits peuvent servir de point de départ (« Partir des droits de »). */
    public const MODELES = [Role::ECOLE_ADMIN, Role::COACH, Role::VISITEUR];

    public function __construct(
        private EntityManagerInterface $em,
        private RolePersoRepository $roles,
        private PermissionResolver $resolver,
    ) {}

    public function trouver(mixed $code): RolePerso
    {
        return (is_string($code) && RolePerso::estCode($code) ? $this->roles->findOneByCode($code) : null)
            ?? throw new \InvalidArgumentException('Rôle personnalisé introuvable.');
    }

    /** @param ?string $modele code d'un rôle de MODELES, ou null pour « Aucun droit » */
    public function creer(mixed $libelle, mixed $description, mixed $modele): RolePerso
    {
        $libelle = $this->libelle($libelle);
        $modeleRole = $modele === null || $modele === '' ? null : Role::tryFrom((string) $modele);
        if ($modele !== null && $modele !== '' && !in_array($modeleRole, self::MODELES, true)) {
            throw new \InvalidArgumentException('Rôle de départ inconnu.');
        }
        $role = new RolePerso('ROLE_PERSO_TMP_'.bin2hex(random_bytes(4)), $libelle, $this->description($description), $modeleRole?->value);
        $this->em->persist($role);
        $this->em->flush();
        // Code définitif à partir de l'identifiant : court, unique et jamais réutilisé.
        (new \ReflectionProperty(RolePerso::class, 'code'))->setValue($role, RolePerso::PREFIXE.$role->getId());
        $this->em->flush();
        $this->resolver->setPersoDefaults($role->getCode(), $modeleRole ? $this->resolver->roleDefaults($modeleRole) : []);
        return $role;
    }

    public function modifier(RolePerso $role, mixed $libelle, mixed $description): RolePerso
    {
        $role->setLibelle($this->libelle($libelle, $role));
        $role->setDescription($this->description($description));
        $this->em->flush();
        return $role;
    }

    /** Copie avec les mêmes droits, nommée « Copie de … ». */
    public function dupliquer(RolePerso $source): RolePerso
    {
        $base = 'Copie de '.$source->getLibelle();
        $nom = mb_substr($base, 0, 80);
        for ($i = 2; $this->roles->findOneBy(['libelle' => $nom]); $i++) {
            $nom = mb_substr($base, 0, 74).' ('.$i.')';
        }
        $copie = $this->creer($nom, $source->getDescription(), $source->getModele());
        $this->resolver->setPersoDefaults($copie->getCode(), $this->resolver->persoDefaults($source->getCode()));
        return $copie;
    }

    public function supprimer(RolePerso $role): void
    {
        $n = $this->nbUtilisateurs($role->getCode());
        if ($n > 0) {
            throw new \InvalidArgumentException(sprintf('Ce rôle est attribué à %d utilisateur(s) : changez d’abord leur profil.', $n));
        }
        $this->resolver->oublierPerso($role->getCode());
        $this->em->remove($role);
        $this->em->flush();
    }

    /** Comptes (actifs ou archivés) qui ont ce rôle. */
    public function nbUtilisateurs(string $code): int
    {
        return (int) $this->em->createQuery('SELECT COUNT(u.id) FROM '.User::class.' u WHERE u.roles LIKE :r')
            ->setParameter('r', '%"'.$code.'"%')->getSingleScalarResult();
    }

    /** Droits d'origine d'un rôle personnalisé : ceux de son modèle. @return list<Permission> */
    public function origine(RolePerso $role): array
    {
        $modele = $role->getModele() ? Role::tryFrom($role->getModele()) : null;
        return $modele ? Permission::defaultsFor([$modele->value]) : [];
    }

    private function libelle(mixed $libelle, ?RolePerso $courant = null): string
    {
        $libelle = is_string($libelle) ? trim(preg_replace('/\s+/', ' ', $libelle)) : '';
        if ($libelle === '') {
            throw new \InvalidArgumentException('Saisissez d’abord un nom de rôle.');
        }
        if (mb_strlen($libelle) > 80) {
            throw new \InvalidArgumentException('Nom de rôle trop long (80 caractères maximum).');
        }
        $reserves = ['administrateur', 'responsable d’école', "responsable d'école", 'coach', 'visiteur'];
        if (in_array(mb_strtolower($libelle), $reserves, true)) {
            throw new \InvalidArgumentException('Ce nom est déjà celui d’un rôle de Groopoo.');
        }
        $autre = $this->roles->findOneBy(['libelle' => $libelle]);
        if ($autre && $autre !== $courant) {
            throw new \InvalidArgumentException('Un rôle porte déjà ce nom.');
        }
        return $libelle;
    }

    private function description(mixed $description): ?string
    {
        $d = is_string($description) ? trim($description) : '';
        if (mb_strlen($d) > 255) {
            throw new \InvalidArgumentException('Description trop longue (255 caractères maximum).');
        }
        return $d === '' ? null : $d;
    }
}
