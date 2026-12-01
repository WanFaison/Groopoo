<?php

namespace App\Service;

use App\Entity\{Abonnement, DemandeDevis, Ecole, User};
use App\Enums\Role;
use App\Repository\{EcoleRepository, UserRepository};
use Doctrine\ORM\EntityManagerInterface;

/**
 * « Activer » une demande d'établissement (Monitoring) : l'établissement devient une organisation
 * cliente avec l'offre Établissement, et son contact reçoit un compte de responsable d'école.
 */
final class ActivationDevisService
{
    public function __construct(
        private EntityManagerInterface $em,
        private EcoleRepository $ecoles,
        private UserRepository $users,
        private AbonnementService $abonnements,
    ) {}

    /**
     * @param array{organisation?: mixed, debut?: mixed, fin?: mixed, quota?: mixed, projets?: mixed, compte?: mixed} $d
     * @return array{organisation: array{id: int, libelle: string, creee: bool}, compte: ?array{username: string, email: string, motDePasse: ?string, existant: bool}}
     */
    public function activer(DemandeDevis $demande, array $d): array
    {
        if ($demande->isTraitee()) {
            throw new \InvalidArgumentException('Cette demande est déjà traitée.');
        }
        $libelle = preg_replace('/\s+/u', ' ', trim((string) ($d['organisation'] ?? $demande->getEtablissement())));
        if (mb_strlen($libelle) < 2 || mb_strlen($libelle) > 80) {
            throw new \InvalidArgumentException('Nom de l’organisation : 2 à 80 caractères.');
        }
        $date = static fn (mixed $v, string $quoi) => is_string($v) && ($x = \DateTimeImmutable::createFromFormat('!Y-m-d', $v)) ? $x : throw new \InvalidArgumentException('Date de '.$quoi.' invalide.');
        $entier = static fn (mixed $v) => $v === null || $v === '' ? null : (filter_var($v, FILTER_VALIDATE_INT) !== false && (int) $v >= 0 ? (int) $v : throw new \InvalidArgumentException('Nombre invalide.'));
        $debut = $date($d['debut'] ?? null, 'début');
        $fin = $date($d['fin'] ?? null, 'fin')->setTime(23, 59, 59);
        if ($fin <= $debut) throw new \InvalidArgumentException('La date de fin doit suivre la date de début.');
        $quota = $entier($d['quota'] ?? $demande->getMembres());
        $projets = $entier($d['projets'] ?? null);

        // Compte du responsable : vérifié avant toute écriture.
        $email = null; $existant = null;
        if (($d['compte'] ?? false) === true) {
            $email = mb_strtolower(trim($demande->getContact()));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new \InvalidArgumentException('Le contact n’est pas une adresse e-mail : décochez « Créer le compte » et créez-le depuis Utilisateurs.');
            }
            $existant = $this->users->findOneBy(['email' => $email]);
            if ($existant && in_array(Role::ADMIN->value, $existant->getRoles(), true)) {
                throw new \InvalidArgumentException('Cette adresse appartient à un administrateur.');
            }
        }

        // Organisation : celle qui porte déjà ce nom (sans tenir compte de la casse), sinon une nouvelle.
        $ecole = null;
        foreach ($this->ecoles->findAll() as $e) {
            if (mb_strtolower(trim((string) $e->getLibelle())) === mb_strtolower($libelle)) { $ecole = $e; break; }
        }
        $creee = !$ecole;
        if ($creee) {
            $ecole = (new Ecole())->setLibelle($libelle)->setArchived(false);
            $this->em->persist($ecole);
        } elseif ($ecole->isArchived()) {
            $ecole->setArchived(false);
        }

        $compte = null;
        if ($email !== null) {
            if ($existant) {
                $existant->addEcole($ecole)->setArchived(false);
                $compte = ['username' => (string) $existant->getUsername(), 'email' => $email, 'motDePasse' => null, 'existant' => true];
            } else {
                $motDePasse = bin2hex(random_bytes(10));
                $local = preg_replace('/[^\p{L}\p{N}]+/u', ' ', strstr($email, '@', true) ?: 'responsable');
                $user = $this->users->createUser($motDePasse, $email, mb_convert_case(trim($local) ?: 'Responsable', MB_CASE_TITLE), '');
                // Identifiant sans espace : la partie de l'adresse avant « @ » (unique).
                $base = mb_substr(preg_replace('/[^a-z0-9._-]+/', '', strstr($email, '@', true) ?: '') ?: 'responsable', 0, 80);
                $username = $base;
                for ($i = 1; $this->users->findOneBy(['username' => $username]); $i++) $username = $base.$i;
                $user->setUsername($username)->setArchived(false)->addRole(Role::ECOLE_ADMIN);
                $user->addEcole($ecole);
                $this->em->persist($user);
                $compte = ['username' => (string) $user->getUsername(), 'email' => $email, 'motDePasse' => $motDePasse, 'existant' => false];
            }
        }

        $demande->setTraitee(true);
        $this->em->flush();
        $this->abonnements->activer($ecole, Abonnement::ETABLISSEMENT, $debut, $fin, $quota, $projets);

        return ['organisation' => ['id' => (int) $ecole->getId(), 'libelle' => (string) $ecole->getLibelle(), 'creee' => $creee], 'compte' => $compte];
    }
}
