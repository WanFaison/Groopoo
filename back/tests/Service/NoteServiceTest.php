<?php

namespace App\Tests\Service;

use App\Entity\{Groupe, Liste};
use App\Repository\{GroupeRepository, ListeRepository};
use App\Service\NoteService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;

final class NoteServiceTest extends TestCase
{
    /** @dataProvider invalidNotes */
    public function testInvalidNotesAreRejectedWithoutWrites(array $notes): void
    {
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->expects(self::never())->method('flush');
        $service = new NoteService($manager, $this->createMock(GroupeRepository::class), $this->createMock(ListeRepository::class));
        $this->expectException(\InvalidArgumentException::class);
        $service->manageNotes($notes);
    }

    public function invalidNotes(): array
    {
        return [[[]], [[['id' => 1, 'note' => 21]]], [[['id' => 1, 'note' => -1]]], [[['id' => 1, 'note' => 'abc']]], [[['id' => 999, 'note' => 10]]]];
    }

    public function testMixedListsAreRejectedBeforeUpdatingAnyGroup(): void
    {
        $first = (new Groupe())->setListe(new Liste());
        $second = (new Groupe())->setListe(new Liste());
        $repository = $this->createMock(GroupeRepository::class);
        $repository->method('find')->willReturnCallback(static fn ($id) => $id === 1 ? $first : $second);
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->expects(self::never())->method('flush');
        $service = new NoteService($manager, $repository, $this->createMock(ListeRepository::class));
        $this->expectException(\InvalidArgumentException::class);
        $service->manageNotes([['id' => 1, 'note' => 12], ['id' => 2, 'note' => 15]]);
    }
}
