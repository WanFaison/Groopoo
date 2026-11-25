<?php

namespace App\Tests\Service;

use App\Entity\{Jour, JourPointage, Liste, User};
use App\Repository\JourPointageRepository;
use App\Service\{CoachService, JourPointageService};
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class JourPointageServiceTest extends TestCase
{
    private function user(int $id, string $prenom, string $nom): User
    {
        $u = (new User())->setUsername(strtolower($nom))->setPrenom($prenom)->setNom($nom)->setRoles(['ROLE_COACH']);
        (new \ReflectionProperty(User::class, 'id'))->setValue($u, $id);
        return $u;
    }

    public function testEachCoachHasHisOwnPointageAndManagersSeeProgress(): void
    {
        $thiam = $this->user(1, 'Mouhamet', 'THIAM');
        $traore = $this->user(2, 'Yacine', 'TRAORE');
        $diop = $this->user(3, 'Awa', 'DIOP');
        $jour = (new Jour())->setListe(new Liste());
        $stored = [];
        $repo = $this->createMock(JourPointageRepository::class);
        $repo->method('findOneFor')->willReturnCallback(function (Jour $j, User $u) use (&$stored) {
            foreach ($stored as $p) if ($p->getUser() === $u) return $p;
            return null;
        });
        $repo->method('findForJour')->willReturnCallback(function () use (&$stored) { return array_values($stored); });
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($p) use (&$stored) { $stored[spl_object_id($p)] = $p; });
        $em->method('remove')->willReturnCallback(function ($p) use (&$stored) { unset($stored[spl_object_id($p)]); });
        $coaches = $this->createMock(CoachService::class);
        $coaches->method('getAllCoachInListe')->willReturn([$thiam, $traore, $diop]);
        $service = new JourPointageService($repo, $coaches, $em);

        $service->set($jour, $thiam, true);
        $service->set($jour, $traore, true);
        $service->set($jour, $traore, true); // pas de doublon

        $vuParTraore = $service->describe($jour, $traore);
        self::assertTrue($vuParTraore['moi']['pointee'], 'TRAORE voit SON pointage, pas celui de THIAM');
        self::assertSame([2, 3], [$vuParTraore['faits'], $vuParTraore['attendus']]);
        self::assertSame(['Mouhamet THIAM', 'Yacine TRAORE'], array_column($vuParTraore['pointes'], 'nom'));
        self::assertFalse($service->describe($jour, $diop)['moi']['pointee'], 'DIOP doit encore pointer');
        self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/', $vuParTraore['moi']['le'], 'heure avec fuseau');

        $service->set($jour, $thiam, false);
        $apres = $service->describe($jour, $traore);
        self::assertSame(1, $apres['faits'], 'annuler son pointage ne touche pas celui des autres');
        self::assertTrue($apres['moi']['pointee']);
    }
}
