<?php

namespace App\Tests\Service;

use App\Entity\{Jour, JourPointage, User};
use App\Repository\JourPointageRepository;
use App\Service\CoachService;
use App\Service\JourPointageService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Enregistrer l'appel des groupes d'un coach le marque « pointé » pour la journée. */
final class PointageApresAppelTest extends TestCase
{
    private static function user(int $id): User
    {
        $u = new User();
        (new \ReflectionProperty(User::class, 'id'))->setValue($u, $id);
        return $u;
    }

    public function testPointeLesCoachsSansDoublonNiRetrait(): void
    {
        $jour = new Jour();
        $deja = self::user(7);
        $nouveau = self::user(8);
        $repo = $this->createMock(JourPointageRepository::class);
        $repo->method('findOneFor')->willReturnCallback(fn (Jour $j, User $u) => $u === $deja ? new JourPointage($j, $u) : null);
        $persistes = [];
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('persist')->willReturnCallback(function ($e) use (&$persistes) { $persistes[] = $e; });
        $em->expects(self::once())->method('flush');
        $em->expects(self::never())->method('remove');
        $service = new JourPointageService($repo, $this->createMock(CoachService::class), $em);

        self::assertSame(1, $service->pointerApresAppel($jour, [$deja, $nouveau, $nouveau]));
        self::assertCount(1, $persistes);
        self::assertSame($nouveau, $persistes[0]->getUser());
    }
}
