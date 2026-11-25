<?php

namespace App\Tests\Service;

use App\Controller\Dto\Response\FinalGroupeResponseDto;
use App\Entity\{Groupe, Liste};
use App\Repository\{GroupeRepository, JuryRepository, ListeRepository, SalleRepository, EtudiantRepository, UserRepository};
use App\Service\{CoachService, ExportService, GroupeService};
use Doctrine\ORM\EntityManagerInterface;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PHPUnit\Framework\TestCase;

final class FinalistsTest extends TestCase
{
    public function testRankingSupportsGroupsWithoutACoach(): void
    {
        $group = (new Groupe())->setId('1')->setLibelle('Groupe L3-CPD')->setNote(12);
        $dto = (new FinalGroupeResponseDto())->toDto($group);
        self::assertSame('Non affecté', $dto->getCoach());
        self::assertSame(12.0, $dto->getNote());
    }

    public function testTopTwoIgnoresUnassignedGroups(): void
    {
        $repository = $this->createMock(GroupeRepository::class);
        $repository->method('findAllByListe')->willReturn([new Groupe()]);
        $repository->expects(self::never())->method('findAllByCoachListe');
        $coaches = new CoachService($this->createMock(EntityManagerInterface::class), $this->createMock(UserRepository::class), $repository, $this->createMock(ListeRepository::class));
        $service = (new \ReflectionClass(GroupeService::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(GroupeService::class, 'coachService'))->setValue($service, $coaches);
        (new \ReflectionProperty(GroupeService::class, 'groupeRepository'))->setValue($service, $repository);
        self::assertSame([], $service->getArrayTopNPerCoach(new Liste(), 2));
    }

    public function testExcelExportSupportsMissingCoachAndTheme(): void
    {
        $group = (new Groupe())->setLibelle('Groupe L3-CPD')->setNote(12);
        $repository = $this->createMock(GroupeRepository::class);
        $repository->method('findAllByListe')->willReturn([$group]);
        $ranking = $this->createMock(GroupeService::class);
        $ranking->method('getTop100GroupesByNote')->willReturn([$group]);
        $export = new ExportService($this->createMock(JuryRepository::class), $ranking, $this->createMock(EtudiantRepository::class), $this->createMock(SalleRepository::class), $this->createMock(ListeRepository::class), $repository);
        $path = $export->makeFinalistesSheet(new Liste(), '100', 2);
        try {
            $sheet = IOFactory::load($path)->getActiveSheet();
            self::assertSame('Groupe L3-CPD', $sheet->getCell('A2')->getValue());
            self::assertSame('Non affecté', $sheet->getCell('C2')->getValue());
            self::assertSame('Non affecté', $sheet->getCell('D2')->getValue());
        } finally {
            unlink($path);
        }
    }
}
