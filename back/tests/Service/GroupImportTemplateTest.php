<?php

namespace App\Tests\Service;

use App\Controller\ListeController;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PHPUnit\Framework\TestCase;

final class GroupImportTemplateTest extends TestCase
{
    public function testTemplateShowsCoachAndRoomOnTheGroupLineAndKeepsHelpOutOfTheImportedSheet(): void
    {
        $controller = (new \ReflectionClass(ListeController::class))->newInstanceWithoutConstructor();
        $file = $controller->makeImportTemplateSheet()->getFile()->getPathname();
        try {
            $book = IOFactory::load($file);
            self::assertSame(['Groupes', 'Instructions'], $book->getSheetNames());
            self::assertSame(0, $book->getActiveSheetIndex(), 'l’import lit la première feuille');
            $sheet = $book->getSheet(0);
            self::assertSame(['L3 - Groupe 1', 17, 'DIOP Awa', 'Salle 1'], [
                $sheet->getCell('A1')->getValue(), $sheet->getCell('B1')->getValue(),
                $sheet->getCell('C1')->getValue(), $sheet->getCell('D1')->getValue(),
            ]);
            self::assertNull($sheet->getCell('E1')->getValue(), 'rien après la salle sur la ligne du groupe');
            self::assertSame('Matricule', $sheet->getCell('A2')->getValue());
            self::assertSame('Absences (facultatif)', $sheet->getCell('I2')->getValue(), 'après la nationalité');
            self::assertStringContainsString('Colonne C : coach', implode("\n", array_column($book->getSheet(1)->toArray(), 0)));
        } finally {
            @unlink($file);
        }
    }
}
