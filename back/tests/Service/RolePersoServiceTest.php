<?php

namespace App\Tests\Service;

use App\Entity\RolePerso;
use App\Repository\{RolePermissionRepository, RolePersoRepository};
use App\Service\{PermissionResolver, RolePersoService};
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Rôles personnalisés (§7.6) : validations à la création et code réservé. */
final class RolePersoServiceTest extends TestCase
{
    private function service(?RolePerso $existant = null): RolePersoService
    {
        $repo = $this->createMock(RolePersoRepository::class);
        $repo->method('findOneBy')->willReturn($existant);
        $em = $this->createMock(EntityManagerInterface::class);
        return new RolePersoService($em, $repo, new PermissionResolver($this->createMock(RolePermissionRepository::class), $em));
    }

    /** @dataProvider nomsRefuses */
    public function testRefuseLesNomsInvalides(string $nom, string $message): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage($message);
        $this->service()->creer($nom, null, null);
    }

    public function nomsRefuses(): array
    {
        return [['  ', 'Saisissez d’abord un nom de rôle.'], ['Coach', 'déjà celui d’un rôle de Groopoo'], [str_repeat('a', 81), 'trop long']];
    }

    public function testRefuseUnNomDejaPris(): void
    {
        $this->expectExceptionMessage('Un rôle porte déjà ce nom.');
        $this->service(new RolePerso('ROLE_PERSO_1', 'Assistant'))->creer('Assistant', null, null);
    }

    public function testRefuseUnModeleInconnu(): void
    {
        $this->expectExceptionMessage('Rôle de départ inconnu.');
        $this->service()->creer('Assistant', null, 'ROLE_ADMIN');
    }

    public function testCodePerso(): void
    {
        self::assertTrue(RolePerso::estCode('ROLE_PERSO_4'));
        self::assertFalse(RolePerso::estCode('ROLE_COACH'));
        self::assertSame('ROLE_PERSO_4', PermissionResolver::rolePerso(['ROLE_PERSO_4']));
        self::assertNull(PermissionResolver::rolePerso(['ROLE_COACH']));
    }
}
