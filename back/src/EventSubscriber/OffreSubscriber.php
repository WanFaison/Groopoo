<?php

namespace App\EventSubscriber;

use App\Repository\EcoleRepository;
use App\Service\AbonnementService;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Limites des offres à la création d'un projet (organisations clientes seulement) :
 * offre active, projet restant (Pass : 1), membres au plus le quota (Pass : 400).
 * Le projet est décompté quand la création réussit.
 */
final class OffreSubscriber implements EventSubscriberInterface
{
    private const CREATIONS = ['api_create_groupe', 'api_create_groupe_import'];

    public function __construct(private AbonnementService $abonnements, private EcoleRepository $ecoles) {}

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::CONTROLLER => ['verifier', 4], KernelEvents::RESPONSE => ['decompter', 0]];
    }

    public function verifier(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest() || !in_array($request->attributes->get('_route'), self::CREATIONS, true)) {
            return;
        }
        try {
            $data = $request->toArray();
        } catch (\Throwable) {
            return;
        }
        $ecole = $this->ecoles->find((int) ($data['ecole'] ?? 0));
        if (!$ecole) {
            return;
        }
        $membres = self::compterMembres($data);
        if ($raison = $this->abonnements->refusCreation($ecole, $membres)) {
            throw new HttpException(402, $raison);
        }
        $request->attributes->set('_offre_ecole', $ecole->getId());
    }

    public function decompter(ResponseEvent $event): void
    {
        $request = $event->getRequest();
        $id = $request->attributes->get('_offre_ecole');
        if (!$event->isMainRequest() || !$id || $event->getResponse()->getStatusCode() >= 300) {
            return;
        }
        if ($ecole = $this->ecoles->find($id)) {
            $this->abonnements->consommerProjet($ecole);
        }
    }

    /** Membres envoyés : liste « etudiants » (génération) ou groupes importés « etudiantGroups ». */
    public static function compterMembres(array $data): int
    {
        if (is_array($data['etudiants'] ?? null)) {
            return count($data['etudiants']);
        }
        $n = 0;
        foreach (is_array($data['etudiantGroups'] ?? null) ? $data['etudiantGroups'] : [] as $g) {
            $n += is_array($g['etudiants'] ?? null) ? count($g['etudiants']) : 0;
        }
        return $n;
    }
}
