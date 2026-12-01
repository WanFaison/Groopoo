<?php

namespace App\Tests\Service;

use App\Entity\User;
use App\Repository\AbonnementRepository;
use App\Repository\CommandeRepository;
use App\Repository\EcoleRepository;
use App\Repository\UserRepository;
use App\Service\AbonnementService;
use App\Service\InscriptionService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Inscription : le nom de famille est le dernier mot du nom complet. */
final class InscriptionServiceTest extends TestCase
{
    /** @return array{0: string, 1: string} prénom et nom passés à createUser */
    private function inscrire(string $nomComplet): array
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $users = $this->createMock(UserRepository::class);
        $users->method('findOneBy')->willReturn(null);
        $recu = [];
        $users->method('createUser')->willReturnCallback(function ($mdp, $email, $nom, $prenom) use (&$recu) {
            $recu = [$prenom, $nom];
            return (new User())->setUsername('u')->setEmail($email)->setNom($nom)->setPrenom($prenom);
        });
        $ecoles = $this->createMock(EcoleRepository::class);
        $ecoles->method('findOneBy')->willReturn(null);
        $abos = new AbonnementService($em, $this->createMock(CommandeRepository::class), $this->createMock(AbonnementRepository::class));
        (new InscriptionService($em, $users, $ecoles, $abos))->inscrire($nomComplet, 'a@lycee.sn', 'motdepasse-long', 'Lycée X', true);
        return $recu;
    }

    public function testDernierMotCommeNomDeFamille(): void
    {
        self::assertSame(['El Hadji Amadou', 'TALL'], $this->inscrire('El Hadji Amadou TALL'));
        self::assertSame(['Awa', 'Diop'], $this->inscrire('Awa Diop'));
        self::assertSame(['Moussa', 'Moussa'], $this->inscrire('Moussa'));
    }
}
