<?php

namespace App\Controller;

use App\Controller\Dto\RestResponse;
use App\Entity\AuditLog;
use App\EventSubscriber\AuditLogSubscriber;
use App\Repository\AuditLogRepository;
use App\Service\AuditLabels;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[IsGranted('ROLE_ADMIN')]
class MonitoringController extends AbstractController
{
    public function __construct(private AuditLogRepository $logs) {}

    #[Route('/api/monitoring/logs', name: 'api_monitoring_logs', methods: ['GET'])]
    public function logs(Request $request): JsonResponse
    {
        $page = max(0, $request->query->getInt('page', 0));
        $limit = min(100, max(1, $request->query->getInt('limit', 25)));
        $filters = [
            'user' => trim($request->query->getString('user', '')),
            'errors' => $request->query->getBoolean('errors', false),
            'from' => self::date($request->query->getString('from', '')),
            'to' => ($to = self::date($request->query->getString('to', ''))) ? $to->modify('+1 day') : null,
        ];
        $action = trim($request->query->getString('action', ''));
        if ($action !== '') {
            $filters['routes'] = AuditLabels::routesMatching($action) ?: ['__aucune__'];
        }
        $paginator = $this->logs->search($page, $limit, $filters);
        $results = array_map(static fn (AuditLog $l) => [
            'id' => $l->getId(),
            'date' => $l->getCreatedAt()->format(DATE_ATOM),
            'utilisateur' => $l->getUsername(),
            'action' => AuditLabels::label($l->getRoute(), $l->getMethod()),
            'methode' => $l->getMethod(),
            'chemin' => $l->getPath(),
            'statut' => $l->getStatus(),
            'duree' => $l->getDurationMs(),
            'ip' => $l->getIp(),
            'message' => $l->getMessage(),
        ], iterator_to_array($paginator));
        $total = count($paginator);
        return RestResponse::paginateResponse($results, $page, $total, (int) ceil($total / $limit), JsonResponse::HTTP_OK);
    }

    #[Route('/api/monitoring/stats', name: 'api_monitoring_stats', methods: ['GET'])]
    public function stats(): JsonResponse
    {
        $stats = $this->logs->stats(new \DateTime('-24 hours'));
        $stats['top'] = array_map(static fn (array $row) => ['action' => AuditLabels::label($row['route'], 'POST'), 'nombre' => (int) $row['n']], $stats['top']);
        $stats['conservationJours'] = AuditLogSubscriber::RETENTION_DAYS;
        // Fuseau utilisé par PHP sur le serveur (les heures sont converties dans l'heure locale du navigateur).
        $stats['fuseauServeur'] = date_default_timezone_get();
        return new JsonResponse(['results' => $stats, 'status' => JsonResponse::HTTP_OK]);
    }

    private static function date(string $value): ?\DateTime
    {
        $date = \DateTime::createFromFormat('!Y-m-d', $value);
        return $date ?: null;
    }
}
