<?php

namespace App\Tests\Service;

use App\Entity\{Groupe, Jury, Liste, Theme};
use App\Repository\{EtudiantRepository, JuryRepository};
use App\Service\JuryService;
use PHPUnit\Framework\TestCase;

final class JuryThemeTest extends TestCase
{
    public function testJuryIncludesTheCurrentThemeOfEachGroup(): void
    {
        $service = new JuryService($this->createMock(JuryRepository::class), $this->createMock(EtudiantRepository::class));
        $jury = (new Jury())->setId('1')->setLibelle('Jury 1');
        $list = (new Liste())->setId('1')->setLibelle('Étudiants');
        $theme = (new Theme())->setLibelle('SIE Kids');
        $first = (new Groupe())->setId('10')->setLibelle('Groupe 10')->setListe($list);
        $second = (new Groupe())->setId('11')->setLibelle('Groupe 11')->setListe($list);
        $theme->addGroupe($first);
        $jury->addGroupe($first)->addGroupe($second);
        $groups = $service->juryCoachesDto([$jury])[0]['groupes'];
        self::assertSame('SIE Kids', $groups[0]['theme']);
        self::assertSame('', $groups[1]['theme']);
        $first->setTheme((new Theme())->setLibelle('Recrutement'));
        self::assertSame('Recrutement', $service->juryCoachesDto([$jury])[0]['groupes'][0]['theme']);
    }
}
