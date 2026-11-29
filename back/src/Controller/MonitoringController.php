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
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

#[IsGranted('ROLE_ADMIN')]
class MonitoringController extends AbstractController
{
    public function __construct(private AuditLogRepository $logs, private \App\Repository\ListeRepository $listes) {}

    #[Route('/api/monitoring/logs', name: 'api_monitoring_logs', methods: ['GET'])]
    public function logs(Request $request): JsonResponse
    {
        $page = max(0, $request->query->getInt('page', 0));
        $limit = min(100, max(1, $request->query->getInt('limit', 25)));
        $paginator = $this->logs->search($page, $limit, $this->filtres($request));
        $entrees = iterator_to_array($paginator);
        $total = count($paginator);
        return RestResponse::paginateResponse($this->lignes($entrees), $page, $total, (int) ceil($total / $limit), JsonResponse::HTTP_OK);
    }

    /** « Exporter le journal » : les entrées filtrées (5 000 au plus), en CSV lisible par Excel. */
    #[Route('/api/monitoring/export', name: 'api_monitoring_export', methods: ['GET'])]
    public function export(Request $request): Response
    {
        $entrees = iterator_to_array($this->logs->search(0, 5000, $this->filtres($request)));
        $f = fopen('php://temp', 'r+');
        fwrite($f, "\xEF\xBB\xBF"); // BOM : accents corrects dans Excel
        fputcsv($f, ['Date', 'Action', 'Utilisateur', 'Projet', 'Statut', 'Code HTTP', 'Message', 'Durée (ms)', 'Adresse IP', 'Chemin'], ';');
        foreach ($this->lignes($entrees) as $l) {
            fputcsv($f, [
                (new \DateTime($l['date']))->format('d/m/Y H:i:s'), $l['action'], $l['utilisateur'] ?? '', $l['projet'] ?? '',
                $l['statut'] < 400 ? 'Réussie' : 'Erreur', $l['statut'], $l['message'] ?? '', $l['duree'], $l['ip'] ?? '', $l['chemin'],
            ], ';');
        }
        rewind($f);
        $csv = stream_get_contents($f);
        fclose($f);
        return new Response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="Groopoo_journal.csv"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** Actions proposées dans le filtre « Action ». */
    #[Route('/api/monitoring/actions', name: 'api_monitoring_actions', methods: ['GET'])]
    public function actions(): JsonResponse
    {
        return new JsonResponse(['results' => AuditLabels::catalogue(), 'status' => JsonResponse::HTTP_OK]);
    }

    #[Route('/api/monitoring/stats', name: 'api_monitoring_stats', methods: ['GET'])]
    public function stats(Request $request): JsonResponse
    {
        $stats = $this->logs->stats(self::depuis($request->query->getString('periode', '24h')) ?? new \DateTime('-24 hours'));
        $stats['top'] = array_map(static fn (array $row) => ['action' => AuditLabels::label($row['route'], 'POST'), 'nombre' => (int) $row['n']], $stats['top']);
        $stats['conservationJours'] = AuditLogSubscriber::RETENTION_DAYS;
        // Fuseau utilisé par PHP sur le serveur (les heures sont converties dans l'heure locale du navigateur).
        $stats['fuseauServeur'] = date_default_timezone_get();
        return new JsonResponse(['results' => $stats, 'status' => JsonResponse::HTTP_OK]);
    }

    /** Filtres communs au tableau et à l'export. */
    private function filtres(Request $request): array
    {
        $statut = $request->query->getString('statut', '');
        $filters = [
            'user' => trim($request->query->getString('user', '')),
            'q' => trim($request->query->getString('q', '')),
            'errors' => $request->query->getBoolean('errors', false) || $statut === 'erreur',
            'statut' => $statut,
            'since' => self::depuis($request->query->getString('periode', '')),
            'from' => self::date($request->query->getString('from', '')),
            'to' => ($to = self::date($request->query->getString('to', ''))) ? $to->modify('+1 day') : null,
        ];
        $route = trim($request->query->getString('route', ''));
        $action = trim($request->query->getString('action', ''));
        if ($route !== '') {
            $filters['routes'] = [$route];
        } elseif ($action !== '') {
            $filters['routes'] = AuditLabels::routesMatching($action) ?: ['__aucune__'];
        }
        return $filters;
    }

    /** @param list<AuditLog> $entrees */
    private function lignes(array $entrees): array
    {
        $ids = array_values(array_unique(array_filter(array_map(static fn (AuditLog $l) => $l->getListeId(), $entrees))));
        $projets = [];
        if ($ids) {
            foreach ($this->listes->findBy(['id' => $ids]) as $liste) {
                $projets[$liste->getId()] = $liste->getLibelle();
            }
        }
        return array_map(static fn (AuditLog $l) => [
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
            'projetId' => $l->getListeId(),
            // Projet supprimé depuis : on garde la trace de son identifiant.
            'projet' => $l->getListeId() ? ($projets[$l->getListeId()] ?? 'Projet supprimé (n° '.$l->getListeId().')') : null,
        ], $entrees);
    }

    private static function depuis(string $periode): ?\DateTime
    {
        return match ($periode) {
            '24h' => new \DateTime('-24 hours'),
            '7j' => new \DateTime('-7 days'),
            '30j' => new \DateTime('-30 days'),
            default => null,
        };
    }

    private static function date(string $value): ?\DateTime
    {
        $date = \DateTime::createFromFormat('!Y-m-d', $value);
        return $date ?: null;
    }
}
