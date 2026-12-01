<?php

namespace App\EventSubscriber;

use App\Service\ProjetDeRequete;
use Doctrine\DBAL\Connection;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Projet verrouillé (« Verrouiller… ») : plus aucune modification, quel que soit le compte.
 * Restent permis : déverrouiller / archiver / renommer via liste-modif (réservé aux gestionnaires),
 * supprimer, et les exports. L'interface désactivait déjà ces actions ; le serveur les refuse aussi.
 */
final class ProjetVerrouilleSubscriber implements EventSubscriberInterface
{
    private const PERMIS = ['api_liste_modif', 'api_liste_delete', 'api_final_jury', 'api_etudiant_export', 'api_liste_transfer'];

    public function __construct(
        private ProjetDeRequete $projets,
        private Connection $connection,
        private ?\App\Service\AbonnementService $abonnements = null,
        private ?\App\Repository\EcoleRepository $ecoles = null,
    ) {}

    public static function getSubscribedEvents(): array
    {
        // Après les contrôles de droits (PermissionSubscriber, priorité 10).
        return [KernelEvents::CONTROLLER => ['verifier', 5]];
    }

    public function verifier(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest() || $request->isMethodSafe() || !str_starts_with($request->getPathInfo(), '/api/')
            || str_starts_with($request->getPathInfo(), '/api/public/') || in_array($request->attributes->get('_route'), self::PERMIS, true)) {
            return;
        }
        $liste = $this->projets->projet($request);
        if (!$liste) {
            return;
        }
        try {
            $verrouille = (bool) $this->connection->fetchOne('SELECT is_complete FROM liste WHERE id = ?', [$liste]);
        } catch (\Throwable) {
            return;
        }
        if ($verrouille) {
            throw new HttpException(423, 'Ce projet est verrouillé : plus aucune modification n’est possible. Un administrateur peut le déverrouiller.');
        }
        // Organisation cliente dont le Pass est échu : projets en lecture seule (exports toujours possibles).
        if ($this->abonnements && $this->ecoles) {
            try {
                $ecole = $this->ecoles->find((int) $this->connection->fetchOne('SELECT ecole_id FROM liste WHERE id = ?', [$liste]));
            } catch (\Throwable) {
                $ecole = null;
            }
            if ($ecole && $this->abonnements->lectureSeule($ecole)) {
                throw new HttpException(423, 'Votre offre est échue : le projet est en lecture seule. Renouvelez votre Pass Projet pour le modifier à nouveau.');
            }
        }
    }
}
