<?php

namespace App\Tests\Security;

use App\EventSubscriber\ProjetVerrouilleSubscriber;
use App\Service\ProjetDeRequete;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\HttpKernel\HttpKernelInterface;

/** Projet verrouillé : le serveur refuse les modifications (l'interface les désactivait seulement). */
final class ProjetVerrouilleTest extends TestCase
{
    private function verifier(Request $request, bool $verrouille): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('fetchOne')->willReturnCallback(fn (string $sql) => str_contains($sql, 'is_complete') ? (int) $verrouille : 7);
        $event = new ControllerEvent($this->createMock(HttpKernelInterface::class), static fn () => null, $request, HttpKernelInterface::MAIN_REQUEST);
        (new ProjetVerrouilleSubscriber(new ProjetDeRequete($connection), $connection))->verifier($event);
    }

    private static function json(string $method, string $path, array $body, string $route): Request
    {
        $r = Request::create($path, $method, [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($body));
        $r->attributes->set('_route', $route);
        return $r;
    }

    public function testNotesRefuseesSurUnProjetVerrouille(): void
    {
        $this->expectException(HttpException::class);
        $this->expectExceptionMessage('verrouillé');
        $this->verifier(self::json('POST', '/api/notes', ['notes' => [['id' => 3, 'note' => 12]]], 'app_notes'), true);
    }

    public function testNotesPermisesSurUnProjetOuvert(): void
    {
        $this->verifier(self::json('POST', '/api/notes', ['notes' => [['id' => 3, 'note' => 12]]], 'app_notes'), false);
        $this->addToAssertionCount(1);
    }

    public function testDeverrouillerResteToujoursPossible(): void
    {
        $r = Request::create('/api/liste-modif?liste=7&motif=deverr', 'PATCH');
        $r->attributes->set('_route', 'api_liste_modif');
        $this->verifier($r, true);
        $this->addToAssertionCount(1);
    }

    public function testLesLecturesNeSontPasConcernees(): void
    {
        $r = Request::create('/api/liste-groupe?liste=7');
        $r->attributes->set('_route', 'api_groupe_liste');
        $this->verifier($r, true);
        $this->addToAssertionCount(1);
    }

    public function testProjetRetrouveDepuisUneJournee(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->method('fetchOne')->willReturn(42);
        self::assertSame(42, (new ProjetDeRequete($connection))->projet(self::json('PATCH', '/api/jour-pointage', ['jour' => 5, 'pointee' => true], 'api_jour_pointage')));
    }
}
