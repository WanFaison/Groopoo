<?php

namespace App\Tests\Security;

use App\Controller\UserController;
use App\Entity\Ecole;
use App\Entity\Etage;
use App\Entity\Salle;
use App\Entity\Theme;
use App\Entity\User;
use App\Enums\Role;
use App\Repository\EcoleRepository;
use App\Repository\UserRepository;
use App\Service\Perimetre;
use App\Service\UserService;
use App\Tests\Connecte;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/** Responsable d'école : gère ses étages, salles, thématiques et comptes coach / visiteur, rien d'autre. */
final class PerimetreTest extends TestCase
{
    private static function ecole(int $id): Ecole
    {
        $e = new Ecole();
        (new \ReflectionProperty(\App\Entity\AbstractEntity::class, 'id'))->setValue($e, $id);
        return $e;
    }

    private static function compte(int $id, Role $role, Ecole ...$ecoles): User
    {
        $u = (new User())->setUsername('u'.$id)->setEmail("u$id@x.sn")->addRole($role);
        (new \ReflectionProperty(User::class, 'id'))->setValue($u, $id);
        foreach ($ecoles as $e) $u->addEcole($e);
        return $u;
    }

    public function testParametresDeSesOrganisationsSeulement(): void
    {
        [$a, $b] = [self::ecole(1), self::ecole(2)];
        $resp = self::compte(10, Role::ECOLE_ADMIN, $a);
        $etage = (new Etage())->setEcole($a);
        $salle = (new Salle())->setEtage($etage);
        $autre = (new Salle())->setEtage((new Etage())->setEcole($b));
        self::assertTrue(Perimetre::parametreModifiable($resp, $etage));
        self::assertTrue(Perimetre::parametreModifiable($resp, $salle));
        self::assertFalse(Perimetre::parametreModifiable($resp, $autre));
        self::assertTrue(Perimetre::parametreModifiable($resp, (new Theme())->setEcole($a)));
        self::assertFalse(Perimetre::parametreModifiable($resp, new Theme()), 'thématique commune : administrateur seulement');
        self::assertFalse(Perimetre::parametreModifiable($resp, $a), 'organisations : administrateur seulement');
        self::assertFalse(Perimetre::parametreModifiable(self::compte(11, Role::COACH, $a), $etage));
    }

    public function testComptesGerables(): void
    {
        [$a, $b] = [self::ecole(1), self::ecole(2)];
        $resp = self::compte(10, Role::ECOLE_ADMIN, $a);
        self::assertTrue(Perimetre::compteGerable($resp, self::compte(20, Role::COACH, $a)));
        self::assertTrue(Perimetre::compteGerable($resp, self::compte(21, Role::VISITEUR, $a)));
        self::assertFalse(Perimetre::compteGerable($resp, self::compte(22, Role::COACH, $b)), 'autre organisation');
        self::assertFalse(Perimetre::compteGerable($resp, self::compte(23, Role::ECOLE_ADMIN, $a)), 'autre responsable');
        self::assertFalse(Perimetre::compteGerable($resp, self::compte(24, Role::ADMIN, $a)), 'administrateur');
        self::assertFalse(Perimetre::compteGerable($resp, $resp), 'soi-même : via Mon profil');
    }

    public function testUnResponsableNePeutPasCreerDeResponsable(): void
    {
        $a = self::ecole(1);
        $c = Connecte::dans(new UserController($this->createMock(EntityManagerInterface::class), $this->createMock(UserService::class),
            $this->createMock(UserRepository::class), $this->createMock(EcoleRepository::class)), self::compte(10, Role::ECOLE_ADMIN, $a));
        $this->expectException(AccessDeniedHttpException::class);
        $c->addUser(Request::create('/api/add-user', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'],
            json_encode(['nom' => 'N', 'prenom' => 'P', 'email' => 'n@x.sn', 'profil' => 'ECOLE_ADMIN', 'ecole' => [1]])));
    }

    public function testUnResponsableNeCreePasDeCoachDansUneAutreOrganisation(): void
    {
        $a = self::ecole(1);
        $c = Connecte::dans(new UserController($this->createMock(EntityManagerInterface::class), $this->createMock(UserService::class),
            $this->createMock(UserRepository::class), $this->createMock(EcoleRepository::class)), self::compte(10, Role::ECOLE_ADMIN, $a));
        $this->expectException(AccessDeniedHttpException::class);
        $c->addUser(Request::create('/api/add-user', 'POST', [], [], [], ['CONTENT_TYPE' => 'application/json'],
            json_encode(['nom' => 'N', 'prenom' => 'P', 'email' => 'n@x.sn', 'profil' => 'COACH', 'ecole' => [2]])));
    }
}
