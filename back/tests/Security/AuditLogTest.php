<?php

namespace App\Tests\Security;

use App\Entity\User;
use App\EventSubscriber\AuditLogSubscriber;
use App\Service\AuditLabels;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\{JsonResponse, Request, Response};
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorage;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;

final class AuditLogTest extends TestCase
{
    private array $rows = [];

    private function record(Request $request, Response $response, ?User $user = null, array $listes = []): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('insert')->willReturnCallback(function (string $table, array $row) { $this->rows[] = $row; return 1; });
        $connection->method('fetchOne')->willReturnCallback(fn (string $sql, array $p) => $listes[explode(' ', $sql)[3].':'.$p[0]] ?? false);
        $tokens = new TokenStorage();
        if ($user) $tokens->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
        $request->attributes->set('_audit_start', microtime(true));
        (new AuditLogSubscriber($connection, $tokens))->record(new TerminateEvent($this->createMock(HttpKernelInterface::class), $request, $response));
    }

    private static function json(string $method, string $path, array $body, string $route): Request
    {
        $request = Request::create($path, $method, [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($body));
        $request->attributes->set('_route', $route);
        return $request;
    }

    public function testFailedLoginKeepsTheTypedNameButNeverThePassword(): void
    {
        $this->record(self::json('POST', '/api/login', ['username' => 'awa', 'password' => 'secret-123'], 'api_login'), new JsonResponse(['error' => 'Invalid credentials'], 401));
        self::assertCount(1, $this->rows);
        self::assertSame('awa', $this->rows[0]['username']);
        self::assertSame(401, $this->rows[0]['status']);
        self::assertSame('Invalid credentials', $this->rows[0]['message']);
        self::assertStringNotContainsString('secret-123', json_encode($this->rows));
    }

    public function testForgottenPasswordRequestKeepsTheTypedIdentifierForTheAdministrator(): void
    {
        $request = self::json('POST', '/api/public/mot-de-passe-oublie', ['identifiant' => 'awa'], 'api_mot_de_passe_oublie');
        $request->attributes->set('_audit_username', 'awa');
        $request->attributes->set('_audit_message', 'Demande de réinitialisation du mot de passe');
        $this->record($request, new JsonResponse(['message' => 'ok'], 202));
        self::assertSame(['awa', 202, 'Demande de réinitialisation du mot de passe'], [$this->rows[0]['username'], $this->rows[0]['status'], $this->rows[0]['message']]);
        self::assertSame('Mot de passe oublié', AuditLabels::label('api_mot_de_passe_oublie', 'POST'));
    }

    public function testWritesAreLoggedWithTheUserButSimpleReadsAreNot(): void
    {
        $admin = (new User())->setUsername('admin')->setRoles(['ROLE_ADMIN']);
        (new \ReflectionProperty(User::class, 'id'))->setValue($admin, 1);
        $this->record(self::json('PATCH', '/api/jour-pointage', ['jour' => 1, 'pointee' => true], 'api_jour_pointage'), new JsonResponse([], 200), $admin);
        $read = Request::create('/api/liste-groupe?liste=1'); $read->attributes->set('_route', 'api_groupe_liste');
        $this->record($read, new JsonResponse([], 200), $admin);
        self::assertCount(1, $this->rows);
        self::assertSame(['admin', 1, 'PATCH', 'api_jour_pointage'], [$this->rows[0]['username'], $this->rows[0]['user_id'], $this->rows[0]['method'], $this->rows[0]['route']]);
    }

    public function testForbiddenAndServerErrorsAreLoggedEvenForReads(): void
    {
        $read = Request::create('/api/liste-groupe?liste=1'); $read->attributes->set('_route', 'api_groupe_liste');
        $this->record($read, new JsonResponse(['error' => 'Cette ressource appartient à une autre école'], 403));
        $this->record(clone $read, new JsonResponse(['error' => 'Une erreur interne est survenue'], 500));
        $expired = Request::create('/api/liste'); $expired->attributes->set('_route', 'api_liste');
        $this->record($expired, new JsonResponse([], 401));
        self::assertSame([403, 500], array_column($this->rows, 'status'), 'pas de bruit pour les sessions expirées');
    }

    public function testServerErrorsKeepTheRealCauseForTheAdministrator(): void
    {
        $request = self::json('PATCH', '/api/etudiant-transfer', [], 'api_etudiant_transfer');
        $request->attributes->set('_audit_error', "TableNotFoundException : Table 'band_it.role_permission' doesn't exist");
        $this->record($request, new JsonResponse(['error' => 'Une erreur interne est survenue'], 500));
        self::assertStringContainsString('role_permission', $this->rows[0]['message']);
    }

    public function testMonitoringItselfAndPreflightAreNotLogged(): void
    {
        $this->record(Request::create('/api/monitoring/logs'), new JsonResponse([], 500));
        $this->record(Request::create('/api/notes', 'OPTIONS'), new Response('', 204));
        self::assertSame([], $this->rows);
    }

    public function testActionLabelsAndSearch(): void
    {
        self::assertSame('Saisie des notes', AuditLabels::label('app_notes', 'POST'));
        self::assertContains('app_mark_absence', AuditLabels::routesMatching('émargement'));
        self::assertSame('Action (api_inconnue)', AuditLabels::label('api_inconnue', 'POST'));
    }

    public function testTheProjectIsKeptWhenTheRequestNamesIt(): void
    {
        $this->record(self::json('POST', '/api/assign-theme', ['liste' => 7], 'api_assign_theme'), new JsonResponse([], 200));
        self::assertSame(7, $this->rows[0]['liste_id']);
    }

    public function testTheProjectIsFoundFromAGroupOrADay(): void
    {
        $this->record(self::json('PATCH', '/api/jour-pointage', ['jour' => 3], 'api_jour_pointage'), new JsonResponse([], 200), null, ['jour:3' => 12]);
        $this->record(Request::create('/api/remove-coach?coach=2&jury=5', 'DELETE'), new JsonResponse([], 200), null, ['jury:5' => 9]);
        $this->record(self::json('POST', '/api/add-ecole', ['data' => 'ISM'], 'api_add_ecole'), new JsonResponse([], 200));
        self::assertSame([12, 9, null], array_column($this->rows, 'liste_id'));
    }
}
