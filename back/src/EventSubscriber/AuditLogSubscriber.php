<?php

namespace App\EventSubscriber;

use App\Entity\User;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorageInterface;

/**
 * Journalise, après l'envoi de la réponse, les actions de l'API :
 * toutes les écritures, les connexions, et les erreurs (consultations comprises dès 403, et 5xx).
 * Écrit hors transaction : une action annulée reste visible avec son statut d'erreur.
 * Aucun contenu de requête n'est conservé (seul l'identifiant saisi à la connexion).
 */
final class AuditLogSubscriber implements EventSubscriberInterface
{
    public const RETENTION_DAYS = 90;

    public function __construct(
        private Connection $connection,
        private TokenStorageInterface $tokens,
        private ?LoggerInterface $logger = null,
    ) {}

    public static function getSubscribedEvents(): array
    {
        return [
            KernelEvents::REQUEST => ['start', 4096],
            KernelEvents::TERMINATE => ['record', -1024],
        ];
    }

    public function start(RequestEvent $event): void
    {
        if ($event->isMainRequest()) {
            $event->getRequest()->attributes->set('_audit_start', microtime(true));
        }
    }

    public function record(TerminateEvent $event): void
    {
        $request = $event->getRequest();
        $path = $request->getPathInfo();
        $status = $event->getResponse()->getStatusCode();
        $route = $request->attributes->get('_route');
        if (!str_starts_with($path, '/api/') || $request->isMethod('OPTIONS') || str_starts_with($path, '/api/monitoring')) {
            return;
        }
        $write = !$request->isMethodSafe();
        // Consultations : seulement les refus d'accès et les erreurs serveur (pas les 401 de session expirée).
        if (!$write && !($status === 403 || $status >= 500)) {
            return;
        }
        $user = $this->tokens->getToken()?->getUser();
        $username = $user instanceof User ? $user->getUserIdentifier() : null;
        if ($route === 'api_login' && !$username) {
            try {
                $typed = $request->toArray()['username'] ?? null;
                $username = is_string($typed) ? mb_substr(trim($typed), 0, 100) : null;
            } catch (\Throwable) {
            }
        }
        if (!$username && is_string($request->attributes->get('_audit_username'))) {
            $username = $request->attributes->get('_audit_username');
        }
        $message = is_string($request->attributes->get('_audit_message')) ? $request->attributes->get('_audit_message') : null;
        if ($status >= 400) {
            $body = json_decode((string) $event->getResponse()->getContent(), true);
            $text = is_array($body) ? ($body['error'] ?? $body['message'] ?? null) : null;
            $message = is_string($text) ? mb_substr($text, 0, 255) : null;
            // Erreur serveur : la cause technique (ex. table manquante) plutôt que le message générique.
            $cause = $request->attributes->get('_audit_error');
            if ($status >= 500 && is_string($cause)) {
                $message = $cause;
            }
        }
        $start = $request->attributes->get('_audit_start');
        $ligne = [
            'created_at' => (new \DateTime())->format('Y-m-d H:i:s'),
            'user_id' => $user instanceof User ? $user->getId() : null,
            'username' => $username,
            'method' => $request->getMethod(),
            'route' => is_string($route) ? mb_substr($route, 0, 100) : null,
            'path' => mb_substr($path, 0, 255),
            'status' => $status,
            'duration_ms' => is_float($start) ? (int) round((microtime(true) - $start) * 1000) : 0,
            'ip' => $request->getClientIp(),
            'message' => $message,
        ];
        try {
            $liste = $this->projetDe($request);
            try {
                $this->connection->insert('audit_log', $ligne + ['liste_id' => $liste]);
            } catch (\Doctrine\DBAL\Exception\InvalidFieldNameException) {
                // Colonne liste_id pas encore créée (SQL de mise à jour non passé) : on journalise sans le projet.
                $this->connection->insert('audit_log', $ligne);
            }
            // Purge occasionnelle des entrées trop anciennes.
            if (random_int(1, 200) === 1) {
                $this->connection->executeStatement('DELETE FROM audit_log WHERE created_at < ?',
                    [(new \DateTime('-'.self::RETENTION_DAYS.' days'))->format('Y-m-d H:i:s')]);
            }
        } catch (\Throwable $error) {
            // Le monitoring ne doit jamais casser l'application.
            $this->logger?->warning('Journal d’audit indisponible : '.$error->getMessage());
        }
    }

    /** Projet touché : identifiant « liste » de la requête, ou retrouvé depuis un groupe, une journée, un jury, une rotation, un étudiant. */
    private function projetDe(\Symfony\Component\HttpFoundation\Request $request): ?int
    {
        $data = [];
        try {
            $data = $request->getContent() !== '' ? $request->toArray() : [];
        } catch (\Throwable) {
        }
        $valeur = static function (string $champ) use ($request, $data): ?int {
            foreach ([$request->query->get($champ), $request->attributes->get($champ), $data[$champ] ?? null] as $v) {
                if (is_scalar($v) && ($id = filter_var($v, FILTER_VALIDATE_INT)) && $id > 0) return $id;
            }
            return null;
        };
        if ($id = $valeur('liste')) {
            return $id;
        }
        $requetes = [
            'groupe' => 'SELECT liste_id FROM groupe WHERE id = ?',
            'jour' => 'SELECT liste_id FROM jour WHERE id = ?',
            'jury' => 'SELECT liste_id FROM jury WHERE id = ?',
            'rotation' => 'SELECT liste_id FROM rotation WHERE id = ?',
            'etudiant' => 'SELECT g.liste_id FROM etudiant e JOIN groupe g ON g.id = e.groupe_id WHERE e.id = ?',
        ];
        foreach ($requetes as $champ => $sql) {
            if ($id = $valeur($champ)) {
                try {
                    $liste = $this->connection->fetchOne($sql, [$id]);
                    if ($liste) return (int) $liste;
                } catch (\Throwable) {
                }
            }
        }
        return null;
    }
}
