<?php

namespace App\Controller;

use App\Controller\Dto\Response\UserResponseDto;
use App\Controller\Dto\RestResponse;
use App\Entity\Abonnement;
use App\Entity\Commande;
use App\Entity\Ecole;
use App\Entity\Reglage;
use App\Entity\User;
use App\Repository\CommandeRepository;
use App\Repository\EcoleRepository;
use App\Repository\ReglageRepository;
use App\Service\AbonnementService;
use App\Service\InscriptionService;
use App\Service\PermissionResolver;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Inscription, offres, commandes et abonnements (phase 1 : paiement par lien, validation manuelle). */
class AbonnementController extends AbstractController
{
    /** Réglages de paiement affichés au client (Paramètres › Paiement). */
    public const REGLAGES = ['wave_lien', 'wave_numero', 'orange_code', 'orange_numero', 'paiement_consignes'];
    public const LIMITE_INSCRIPTIONS_PAR_HEURE = 5;

    public function __construct(
        private AbonnementService $abonnements,
        private CommandeRepository $commandes,
        private ReglageRepository $reglages,
        private EntityManagerInterface $em,
    ) {}

    #[Route('/api/public/inscription', name: 'api_inscription', methods: ['POST'])]
    public function inscrire(Request $request, InscriptionService $inscription, JWTTokenManagerInterface $jwt, PermissionResolver $permissions, Connection $connection,
        #[Autowire('%kernel.environment%')] string $environnement = 'prod'): JsonResponse
    {
        // Limite anti-abus appliquée en production seulement : les essais en local ne sont jamais bloqués.
        $recentes = 0;
        if ($environnement === 'prod') {
            try {
                $recentes = (int) $connection->fetchOne('SELECT COUNT(*) FROM audit_log WHERE route = ? AND ip = ? AND status < 400 AND created_at >= ?',
                    ['api_inscription', $request->getClientIp(), (new \DateTime('-1 hour'))->format('Y-m-d H:i:s')]);
            } catch (\Throwable) {
            }
        }
        if ($recentes >= self::LIMITE_INSCRIPTIONS_PAR_HEURE) {
            return new JsonResponse(['error' => 'Trop d’inscriptions depuis cette connexion : réessayez dans une heure.'], JsonResponse::HTTP_TOO_MANY_REQUESTS);
        }
        $d = self::donnees($request);
        try {
            $user = $inscription->inscrire($d['nom'] ?? null, $d['email'] ?? null, $d['motDePasse'] ?? null, $d['organisation'] ?? null, $d['cgu'] ?? null);
        } catch (\InvalidArgumentException $e) {
            return new JsonResponse(['error' => $e->getMessage()], JsonResponse::HTTP_UNPROCESSABLE_ENTITY);
        }
        $request->attributes->set('_audit_username', $user->getUserIdentifier());
        $roles = $user->getRoles();
        $dto = (new UserResponseDto())->toDto($user, $roles);
        return new JsonResponse([
            'message' => 'Compte créé.', 'status' => 201, 'token' => $jwt->create($user),
            'user' => ['id' => $dto->getId(), 'username' => $dto->getUsername(), 'role' => $dto->getRoles()[0], 'ecole' => $dto->getEcole(),
                'ecoleT' => $dto->getEcoleT(), 'prenom' => $user->getPrenom(), 'nom' => $user->getNom(), 'permissions' => $permissions->codesOf($user)],
        ], JsonResponse::HTTP_CREATED);
    }

    /** Moyens de paiement à afficher (liens et numéros marchands saisis par l'administrateur). */
    #[Route('/api/public/paiement-infos', name: 'api_paiement_infos', methods: ['GET'])]
    public function paiementInfos(): JsonResponse
    {
        return new JsonResponse(['results' => $this->lireReglages() + ['pass' => AbonnementService::PASS], 'status' => 200]);
    }

    /** Offre de l'organisation du compte connecté, et commande en cours. */
    #[Route('/api/mon-abonnement', name: 'api_mon_abonnement', methods: ['GET'])]
    public function monAbonnement(): JsonResponse
    {
        $ecole = $this->ecoleDuCompte();
        if (!$ecole) {
            return new JsonResponse(['results' => ['cliente' => false], 'status' => 200]);
        }
        $enCours = null;
        try {
            $enCours = $this->commandes->findOneBy(['ecole' => $ecole, 'statut' => [Commande::EN_ATTENTE, Commande::DECLAREE, Commande::REFUSEE]], ['id' => 'DESC']);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
        }
        return new JsonResponse(['results' => [
            'cliente' => $this->abonnements->estCliente($ecole),
            'organisation' => $ecole->getLibelle(),
            'actif' => AbonnementService::ligneAbonnement($this->abonnements->actif($ecole)),
            'dernier' => AbonnementService::ligneAbonnement($this->abonnements->dernier($ecole)),
            'commande' => $enCours ? AbonnementService::ligneCommande($enCours) : null,
            'pass' => AbonnementService::PASS,
        ], 'status' => 200]);
    }

    #[Route('/api/commandes', name: 'api_commande_creer', methods: ['POST'])]
    public function commander(Request $request): JsonResponse
    {
        $user = $this->getUser();
        $ecole = $this->ecoleDuCompte();
        if (!$user instanceof User || !$ecole) {
            return new JsonResponse(['error' => 'Aucune organisation rattachée à ce compte.'], JsonResponse::HTTP_UNPROCESSABLE_ENTITY);
        }
        $c = $this->abonnements->commander($user, $ecole, self::donnees($request)['moyen'] ?? null);
        return new JsonResponse(['data' => AbonnementService::ligneCommande($c), 'status' => 201], JsonResponse::HTTP_CREATED);
    }

    #[Route('/api/commandes/declarer', name: 'api_commande_declarer', methods: ['PATCH'])]
    public function declarer(Request $request): JsonResponse
    {
        $d = self::donnees($request);
        $c = $this->commandeDuCompte($d['reference'] ?? null);
        $this->abonnements->declarer($c, $d['telephone'] ?? null, $d['transaction'] ?? null);
        return new JsonResponse(['message' => 'Paiement déclaré : nous le vérifions.', 'data' => AbonnementService::ligneCommande($c), 'status' => 200]);
    }

    // ---- Administrateur de la plateforme ----

    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/commandes', name: 'api_monitoring_commandes', methods: ['GET'])]
    public function commandes(): JsonResponse
    {
        try {
            $liste = $this->commandes->findBy([], ['id' => 'DESC'], 200);
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
            $liste = [];
        }
        $lignes = array_map([AbonnementService::class, 'ligneCommande'], $liste);
        return RestResponse::paginateResponse($lignes, 0, count($lignes), 1, JsonResponse::HTTP_OK);
    }

    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/commande-valider', name: 'api_monitoring_commande_valider', methods: ['PATCH'])]
    public function valider(Request $request): JsonResponse
    {
        $c = $this->commandes->find((int) (self::donnees($request)['id'] ?? 0)) ?? throw $this->createNotFoundException('Commande introuvable');
        $a = $this->abonnements->valider($c);
        return new JsonResponse(['message' => sprintf('Pass activé jusqu’au %s.', $a->getFin()?->format('d-m-Y')), 'data' => AbonnementService::ligneCommande($c), 'status' => 200]);
    }

    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/commande-refuser', name: 'api_monitoring_commande_refuser', methods: ['PATCH'])]
    public function refuser(Request $request): JsonResponse
    {
        $d = self::donnees($request);
        $c = $this->commandes->find((int) ($d['id'] ?? 0)) ?? throw $this->createNotFoundException('Commande introuvable');
        $this->abonnements->refuser($c, $d['motif'] ?? null);
        return new JsonResponse(['message' => 'Commande refusée.', 'data' => AbonnementService::ligneCommande($c), 'status' => 200]);
    }

    /** Licence Établissement (après devis) : activation directe. */
    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/monitoring/abonnement-activer', name: 'api_monitoring_abonnement_activer', methods: ['POST'])]
    public function activer(Request $request, EcoleRepository $ecoles): JsonResponse
    {
        $d = self::donnees($request);
        $ecole = $ecoles->find((int) ($d['ecole'] ?? 0)) ?? throw $this->createNotFoundException('Organisation introuvable');
        $date = static fn (mixed $v) => is_string($v) && ($x = \DateTimeImmutable::createFromFormat('!Y-m-d', $v)) ? $x : throw new \InvalidArgumentException('Date invalide.');
        $entier = static fn (mixed $v) => $v === null || $v === '' ? null : (filter_var($v, FILTER_VALIDATE_INT) !== false && (int) $v >= 0 ? (int) $v : throw new \InvalidArgumentException('Nombre invalide.'));
        $a = $this->abonnements->activer($ecole, (string) ($d['offre'] ?? ''), $date($d['debut'] ?? null), $date($d['fin'] ?? null)->setTime(23, 59, 59),
            $entier($d['quota'] ?? null), $entier($d['projets'] ?? null));
        return new JsonResponse(['message' => 'Offre activée.', 'data' => AbonnementService::ligneAbonnement($a), 'status' => 201], JsonResponse::HTTP_CREATED);
    }

    #[IsGranted('ROLE_ADMIN')]
    #[Route('/api/reglages-paiement', name: 'api_reglages_paiement', methods: ['PUT'])]
    public function enregistrerReglages(Request $request): JsonResponse
    {
        $d = self::donnees($request);
        foreach (self::REGLAGES as $cle) {
            if (!array_key_exists($cle, $d)) continue;
            $v = is_string($d[$cle]) ? trim($d[$cle]) : '';
            if (mb_strlen($v) > 500) throw new \InvalidArgumentException('Valeur trop longue (500 caractères maximum).');
            if ($cle === 'wave_lien' && $v !== '' && !preg_match('#^https://#', $v)) throw new \InvalidArgumentException('Le lien Wave doit commencer par https://');
            $r = $this->reglages->find($cle) ?? new Reglage($cle, null);
            $r->setValeur($v === '' ? null : $v);
            $this->em->persist($r);
        }
        $this->em->flush();
        return new JsonResponse(['message' => 'Réglages de paiement enregistrés.', 'data' => $this->lireReglages(), 'status' => 200]);
    }

    // ---- Outils ----

    /** @return array<string, ?string> */
    private function lireReglages(): array
    {
        $r = array_fill_keys(self::REGLAGES, null);
        try {
            foreach ($this->reglages->findBy(['cle' => self::REGLAGES]) as $x) $r[$x->getCle()] = $x->getValeur();
        } catch (\Doctrine\DBAL\Exception\TableNotFoundException) {
        }
        return $r;
    }

    private function ecoleDuCompte(): ?Ecole
    {
        $user = $this->getUser();
        return $user instanceof User ? ($user->getEcoles()->first() ?: null) : null;
    }

    private function commandeDuCompte(mixed $reference): Commande
    {
        $c = is_string($reference) ? $this->commandes->findOneBy(['reference' => $reference]) : null;
        $ecole = $this->ecoleDuCompte();
        if (!$c || !$ecole || $c->getEcole()->getId() !== $ecole->getId()) {
            throw $this->createNotFoundException('Commande introuvable');
        }
        return $c;
    }

    /** @return array<string, mixed> */
    private static function donnees(Request $request): array
    {
        try {
            return $request->getContent() !== '' ? $request->toArray() : [];
        } catch (\Throwable) {
            return [];
        }
    }
}
