<?php

namespace App\Service;

use App\Entity\Ecole;
use App\Entity\User;
use App\Enums\Role;
use App\Repository\EcoleRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Inscription en libre-service (/inscription, étape 1) : crée le compte et son organisation.
 * Le nouveau compte est Responsable d'école de cette seule organisation, sur l'offre Découverte.
 */
final class InscriptionService
{
    public const MIN_MOT_DE_PASSE = 10;

    public function __construct(
        private EntityManagerInterface $em,
        private UserRepository $users,
        private EcoleRepository $ecoles,
        private AbonnementService $abonnements,
    ) {}

    public function inscrire(mixed $nomComplet, mixed $email, mixed $motDePasse, mixed $organisation, mixed $cgu): User
    {
        $nomComplet = is_string($nomComplet) ? trim(preg_replace('/\s+/', ' ', $nomComplet)) : '';
        if (mb_strlen($nomComplet) < 2 || mb_strlen($nomComplet) > 80) {
            throw new \InvalidArgumentException('Indiquez votre nom et prénom.');
        }
        $email = is_string($email) ? mb_strtolower(trim($email)) : '';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 60) {
            throw new \InvalidArgumentException('Cette adresse e-mail semble incomplète.');
        }
        if (!is_string($motDePasse) || mb_strlen($motDePasse) < self::MIN_MOT_DE_PASSE) {
            throw new \InvalidArgumentException('Encore quelques caractères : 10 au minimum.');
        }
        $organisation = is_string($organisation) ? trim(preg_replace('/\s+/', ' ', $organisation)) : '';
        if (mb_strlen($organisation) < 2 || mb_strlen($organisation) > 80) {
            throw new \InvalidArgumentException('Indiquez le nom de votre école ou organisation.');
        }
        if ($cgu !== true) {
            throw new \InvalidArgumentException('Acceptez les conditions d’utilisation pour continuer.');
        }
        if ($this->users->findOneBy(['email' => $email])) {
            throw new \InvalidArgumentException('Un compte existe déjà avec cette adresse e-mail : connectez-vous.');
        }

        // Le nom de famille est le dernier mot : « El Hadji Amadou TALL » → prénom « El Hadji Amadou », nom « TALL ».
        $pos = mb_strrpos($nomComplet, ' ');
        [$prenom, $nom] = $pos === false ? [$nomComplet, $nomComplet] : [mb_substr($nomComplet, 0, $pos), mb_substr($nomComplet, $pos + 1)];

        $libelle = $organisation;
        for ($i = 2; $this->ecoles->findOneBy(['libelle' => $libelle]); $i++) {
            $libelle = mb_substr($organisation, 0, 74).' ('.$i.')';
        }
        $ecole = (new Ecole())->setLibelle($libelle)->setArchived(false);
        $this->em->persist($ecole);

        $user = $this->users->createUser($motDePasse, $email, $nom, $prenom);
        $user->setArchived(false)->addRole(Role::ECOLE_ADMIN);
        $user->addEcole($ecole);
        $this->em->persist($user);
        $this->abonnements->demarrerDecouverte($ecole);
        $this->em->flush();
        return $user;
    }
}
