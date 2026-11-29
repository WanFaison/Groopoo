<?php

namespace App\Tests\Service;

use App\Entity\DemandeDevis;
use App\Repository\DemandeDevisRepository;
use App\Service\DemandeDevisService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

/** Demande de devis de la page publique : validations et limite par adresse IP. */
final class DemandeDevisServiceTest extends TestCase
{
    private function service(int $dejaEnvoyees = 0, ?EntityManagerInterface $em = null): DemandeDevisService
    {
        $repo = $this->createMock(DemandeDevisRepository::class);
        $repo->method('nombreDepuis')->willReturn($dejaEnvoyees);
        return new DemandeDevisService($em ?? $this->createMock(EntityManagerInterface::class), $repo);
    }

    public function testEnregistreUneDemandeValide(): void
    {
        $em = $this->createMock(EntityManagerInterface::class);
        $em->expects(self::once())->method('persist')->with(self::isInstanceOf(DemandeDevis::class));
        $d = $this->service(0, $em)->enregistrer('  ISM   Dakar ', '1200', '+221 77 123 45 67', '1.2.3.4');
        self::assertSame('ISM Dakar', $d->getEtablissement());
        self::assertSame(1200, $d->getMembres());
        self::assertFalse($d->isTraitee());
    }

    /** @dataProvider invalides */
    public function testRefuseLesSaisiesInvalides(mixed $etab, mixed $membres, mixed $contact, string $message): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage($message);
        $this->service()->enregistrer($etab, $membres, $contact, '1.2.3.4');
    }

    public static function invalides(): array
    {
        return [
            ['', 100, 'a@b.sn', 'nom de votre établissement'],
            ['ISM', 0, 'a@b.sn', 'nombre de membres'],
            ['ISM', 'beaucoup', 'a@b.sn', 'nombre de membres'],
            ['ISM', 100, 'pas un contact', 'e-mail ou un numéro WhatsApp'],
            ['ISM', 100, 'a@b', 'e-mail ou un numéro WhatsApp'],
        ];
    }

    public function testLimiteParAdresseIp(): void
    {
        $this->expectExceptionMessage('Trop de demandes');
        $this->service(DemandeDevisService::LIMITE_PAR_HEURE)->enregistrer('ISM', 100, 'a@b.sn', '1.2.3.4');
    }

    public function testContacts(): void
    {
        self::assertTrue(DemandeDevisService::contactValide('contact@ism.sn'));
        self::assertTrue(DemandeDevisService::contactValide('771234567'));
        self::assertTrue(DemandeDevisService::contactValide('+221 77-123-45-67'));
        self::assertFalse(DemandeDevisService::contactValide('1234'));
    }
}
