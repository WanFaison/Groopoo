<?php

namespace App\Service;

use App\Entity\Abonnement;
use App\Entity\Commande;
use App\Entity\Ecole;
use App\Entity\User;
use App\Repository\AbonnementRepository;
use App\Repository\CommandeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Offres et abonnements (spécifications §7.3, §7.5) — phase 1 : paiement par lien marchand,
 * déclaré par le client puis validé par l'administrateur de la plateforme.
 *
 * Une organisation est « cliente » dès qu'elle a un abonnement (créé à l'inscription) ;
 * les organisations historiques, sans abonnement, ne sont pas limitées.
 */
final class AbonnementService
{
    /** Pass Projet : prix (F CFA), durée (jours), membres par projet, projets. */
    public const PASS = ['montant' => 15000, 'jours' => 60, 'membres' => 400, 'projets' => 1];
    public const MOYENS = ['wave' => 'Wave', 'orange' => 'Orange Money'];

    public function __construct(
        private EntityManagerInterface $em,
        private CommandeRepository $commandes,
        private AbonnementRepository $abonnements,
    ) {}

    // ---- Abonnements ----

    public function estCliente(Ecole $ecole): bool
    {
        try {
            return $this->abonnements->count(['ecole' => $ecole]) > 0;
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            return false; // SQL de mise à jour pas encore passé : comportement historique.
        }
    }

    /** Abonnement payant en cours, le plus récent ; null s'il n'y en a pas. */
    public function actif(Ecole $ecole, ?\DateTimeImmutable $maintenant = null): ?Abonnement
    {
        $maintenant ??= new \DateTimeImmutable();
        try {
            $liste = $this->abonnements->findBy(['ecole' => $ecole], ['debut' => 'DESC']);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            return null;
        }
        foreach ($liste as $a) {
            if ($a->estActif($maintenant)) {
                return $a;
            }
        }
        return null;
    }

    /** Dernier abonnement payant (actif ou échu), pour afficher l'échéance. */
    public function dernier(Ecole $ecole): ?Abonnement
    {
        try {
            foreach ($this->abonnements->findBy(['ecole' => $ecole], ['debut' => 'DESC']) as $a) {
                if ($a->getOffre() !== Abonnement::DECOUVERTE) return $a;
            }
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
        }
        return null;
    }

    /**
     * Raison qui empêche de créer un projet de $membres membres, ou null.
     * Organisations historiques (sans abonnement) : jamais limitées.
     */
    public function refusCreation(Ecole $ecole, int $membres, ?\DateTimeImmutable $maintenant = null): ?string
    {
        if (!$this->estCliente($ecole)) {
            return null;
        }
        $actif = $this->actif($ecole, $maintenant);
        if (!$actif) {
            return 'Aucune offre active : activez un Pass Projet pour créer un projet.';
        }
        if ($actif->getProjetsRestants() !== null && $actif->getProjetsRestants() < 1) {
            return 'Votre Pass Projet a déjà servi à créer un projet. Activez un nouveau Pass pour en créer un autre.';
        }
        if ($actif->getQuotaMembres() !== null && $membres > $actif->getQuotaMembres()) {
            return sprintf('Votre offre accepte %d membres au maximum par projet (fichier : %d).', $actif->getQuotaMembres(), $membres);
        }
        return null;
    }

    public function consommerProjet(Ecole $ecole): void
    {
        if ($actif = $this->actif($ecole)) {
            $actif->consommerProjet();
            $this->em->flush();
        }
    }

    /** Projet en lecture seule : organisation cliente sans offre active (Pass échu). */
    public function lectureSeule(Ecole $ecole, ?\DateTimeImmutable $maintenant = null): bool
    {
        return $this->estCliente($ecole) && !$this->actif($ecole, $maintenant);
    }

    public function demarrerDecouverte(Ecole $ecole): Abonnement
    {
        $a = new Abonnement($ecole, Abonnement::DECOUVERTE, new \DateTimeImmutable(), null, null, 0);
        $this->em->persist($a);
        return $a;
    }

    /** Licence Établissement (après devis) ou Pass offert : activation directe par l'administrateur. */
    public function activer(Ecole $ecole, string $offre, \DateTimeImmutable $debut, \DateTimeImmutable $fin, ?int $quota, ?int $projets, ?Commande $commande = null): Abonnement
    {
        if (!in_array($offre, [Abonnement::PASS, Abonnement::ETABLISSEMENT], true)) {
            throw new \InvalidArgumentException('Offre inconnue.');
        }
        if ($fin <= $debut) {
            throw new \InvalidArgumentException('La date de fin doit suivre la date de début.');
        }
        $a = new Abonnement($ecole, $offre, $debut, $fin, $quota, $projets, $commande);
        $this->em->persist($a);
        $this->em->flush();
        return $a;
    }

    // ---- Commandes ----

    public function commander(User $user, Ecole $ecole, mixed $moyen): Commande
    {
        if (!is_string($moyen) || !isset(self::MOYENS[$moyen])) {
            throw new \InvalidArgumentException('Choisissez Wave ou Orange Money.');
        }
        // Une commande en cours suffit : on la reprend au lieu d'en créer une autre.
        foreach ($this->commandes->findBy(['ecole' => $ecole, 'statut' => [Commande::EN_ATTENTE, Commande::DECLAREE]]) as $c) {
            return $c;
        }
        $c = new Commande('GRP-TMP-'.bin2hex(random_bytes(4)), $user, $ecole, Abonnement::PASS, self::PASS['montant'], $moyen);
        $this->em->persist($c);
        $this->em->flush();
        $c->setReference(sprintf('GRP-%04d', $c->getId()));
        $this->em->flush();
        return $c;
    }

    public function declarer(Commande $c, mixed $telephone, mixed $transaction): Commande
    {
        if (!in_array($c->getStatut(), [Commande::EN_ATTENTE, Commande::REFUSEE, Commande::DECLAREE], true)) {
            throw new \InvalidArgumentException('Cette commande ne peut plus être modifiée.');
        }
        $tel = is_string($telephone) ? preg_replace('/\D/', '', $telephone) : '';
        if (str_starts_with($tel, '221') && strlen($tel) === 12) $tel = substr($tel, 3);
        if (strlen($tel) !== 9) {
            throw new \InvalidArgumentException('Le numéro doit compter 9 chiffres.');
        }
        $tx = is_string($transaction) ? trim($transaction) : '';
        if ($tx === '' || mb_strlen($tx) > 60) {
            throw new \InvalidArgumentException('Indiquez le numéro de transaction reçu par SMS.');
        }
        $c->declarer($tel, $tx);
        $this->em->flush();
        return $c;
    }

    /** Validation par l'administrateur : le Pass démarre maintenant pour 60 jours. */
    public function valider(Commande $c, ?\DateTimeImmutable $maintenant = null): Abonnement
    {
        if ($c->getStatut() === Commande::PAYEE) {
            throw new \InvalidArgumentException('Cette commande est déjà validée.');
        }
        $maintenant ??= new \DateTimeImmutable();
        $c->traiter(Commande::PAYEE);
        return $this->activer($c->getEcole(), Abonnement::PASS, $maintenant, $maintenant->modify('+'.self::PASS['jours'].' days'),
            self::PASS['membres'], self::PASS['projets'], $c);
    }

    public function refuser(Commande $c, mixed $motif): Commande
    {
        if ($c->getStatut() === Commande::PAYEE) {
            throw new \InvalidArgumentException('Cette commande est déjà validée.');
        }
        $m = is_string($motif) ? trim($motif) : '';
        $c->traiter(Commande::REFUSEE, $m === '' ? 'Paiement introuvable.' : mb_substr($m, 0, 255));
        $this->em->flush();
        return $c;
    }

    /** @return array<string, mixed> */
    public static function ligneCommande(Commande $c): array
    {
        return [
            'id' => $c->getId(), 'reference' => $c->getReference(), 'offre' => $c->getOffre(), 'montant' => $c->getMontant(),
            'moyen' => $c->getMoyen(), 'moyenLibelle' => self::MOYENS[$c->getMoyen()] ?? $c->getMoyen(), 'statut' => $c->getStatut(),
            'telephone' => $c->getTelephone(), 'transaction' => $c->getTransaction(), 'motif' => $c->getMotif(),
            'creeLe' => $c->getCreeLe()->format(\DateTimeInterface::ATOM), 'declareeLe' => $c->getDeclareeLe()?->format(\DateTimeInterface::ATOM),
            'organisation' => $c->getEcole()->getLibelle(), 'client' => trim(($c->getUser()->getPrenom() ?? '').' '.($c->getUser()->getNom() ?? '')),
            'email' => $c->getUser()->getEmail(),
        ];
    }

    /** @return array<string, mixed>|null */
    public static function ligneAbonnement(?Abonnement $a): ?array
    {
        return $a ? [
            'offre' => $a->getOffre(), 'debut' => $a->getDebut()->format(\DateTimeInterface::ATOM), 'fin' => $a->getFin()?->format(\DateTimeInterface::ATOM),
            'quotaMembres' => $a->getQuotaMembres(), 'projetsRestants' => $a->getProjetsRestants(),
            'reference' => $a->getCommande()?->getReference(),
        ] : null;
    }
}
