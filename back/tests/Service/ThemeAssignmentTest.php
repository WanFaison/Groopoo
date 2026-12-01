<?php

namespace App\Tests\Service;

use App\Controller\ThemeController;
use App\Entity\{Groupe, Liste, Theme};
use App\Repository\{GroupeRepository, ListeRepository, ThemeRepository};
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\{AccessDeniedHttpException, UnprocessableEntityHttpException};

final class ThemeAssignmentTest extends TestCase
{
    private function setupController(Liste $list, array $groups, array $themes, bool $writes = true): ThemeController
    {
        $manager = $this->createMock(EntityManagerInterface::class);
        $manager->expects($writes ? self::once() : self::never())->method('flush');
        if (!$writes) $manager->expects(self::never())->method('persist');
        $lists = $this->createMock(ListeRepository::class);
        $lists->method('find')->willReturn($list);
        $groupRepo = $this->createMock(GroupeRepository::class);
        $groupRepo->method('findAllByListe')->with($list)->willReturn($groups);
        $themeRepo = $this->createMock(ThemeRepository::class);
        $themeRepo->method('find')->willReturnCallback(static function ($id) use ($themes) {
            foreach ($themes as $theme) if ($theme->getId() === $id) return $theme;
            return null;
        });
        return \App\Tests\Connecte::dans(new ThemeController($manager, $themeRepo, $lists, $groupRepo));
    }
    private function request(array $data): Request
    {
        return Request::create('/api/assign-theme', 'POST', [], [], [], ['CONTENT_TYPE'=>'application/json'], json_encode(['liste'=>1] + $data));
    }
    private function groups(Liste $list, int $count): array
    {
        $groups = [];
        for ($i = 1; $i <= $count; $i++) $groups[] = (new Groupe())->setId((string)$i)->setLibelle('Groupe '.$i)->setListe($list);
        return $groups;
    }
    public function testRandomAssignmentCoversEveryGroupAndBalancesReusedThemes(): void
    {
        $list = new Liste(); $groups = $this->groups($list, 8);
        $old = (new Theme())->setId('9');
        $themes = [(new Theme())->setId('1'), (new Theme())->setId('2'), (new Theme())->setId('3')];
        foreach ($groups as $group) $old->addGroupe($group);
        $controller = $this->setupController($list, $groups, $themes);
        $response = $controller->assignTheme($this->request(['themes'=>[['id'=>1],['id'=>2],['id'=>3],['id'=>1]]]));
        self::assertSame(200, $response->getStatusCode());
        $counts = [];
        foreach ($groups as $group) {
            self::assertContains($group->getTheme(), $themes);
            self::assertTrue($group->getTheme()->getGroupes()->contains($group));
            $id = $group->getTheme()->getId(); $counts[$id] = ($counts[$id] ?? 0) + 1;
        }
        sort($counts);
        self::assertSame([2,3,3], $counts);
        self::assertCount(0, $old->getGroupes());
    }
    public function testOneThemeCanBeAssignedToMultipleGroupsAndOneCanBeCleared(): void
    {
        $list = new Liste(); $groups = $this->groups($list, 3); $theme = (new Theme())->setId('4');
        $theme->addGroupe($groups[2]);
        $controller = $this->setupController($list, $groups, [$theme]);
        $controller->assignTheme($this->request(['assignments'=>[['groupe'=>1,'theme'=>4],['groupe'=>2,'theme'=>4],['groupe'=>3,'theme'=>null]]]));
        self::assertSame($theme, $groups[0]->getTheme());
        self::assertSame($theme, $groups[1]->getTheme());
        self::assertNull($groups[2]->getTheme());
        self::assertCount(2, $theme->getGroupes());
    }
    /** @dataProvider invalidPlans */
    public function testInvalidPlanDoesNotPartiallyChangeGroups(array $payload): void
    {
        $list = new Liste(); $groups = $this->groups($list, 2);
        $old = (new Theme())->setId('8'); $old->addGroupe($groups[0]);
        $controller = $this->setupController($list, $groups, [(new Theme())->setId('4'), (new Theme())->setId('5')->setArchived(true)], false);
        try { $controller->assignTheme($this->request($payload)); self::fail('Invalid plan accepted'); }
        catch (UnprocessableEntityHttpException $error) { self::assertSame($old, $groups[0]->getTheme()); }
    }
    public function invalidPlans(): array
    {
        return [
            [['assignments'=>[['groupe'=>1,'theme'=>4],['groupe'=>999,'theme'=>4]]]],
            [['assignments'=>[['groupe'=>1,'theme'=>4],['groupe'=>2,'theme'=>5]]]],
            [['assignments'=>[['groupe'=>1,'theme'=>4],['groupe'=>1,'theme'=>null]]]],
            [['themes'=>[['id'=>4],['id'=>999]]]],
            [['themes'=>[]]],
            [['assignments'=>[['groupe'=>1]]]],
        ];
    }
    public function testLockedListCannotBeModified(): void
    {
        $list = (new Liste())->setComplete(true);
        $controller = $this->setupController($list, [], [], false);
        $this->expectException(AccessDeniedHttpException::class);
        $controller->assignTheme($this->request(['themes'=>[1]]));
    }
    public function testMoreThemesThanGroupsIsAllowed(): void
    {
        $list = new Liste(); $groups = $this->groups($list, 1);
        $themes = [(new Theme())->setId('1'), (new Theme())->setId('2')];
        $controller = $this->setupController($list, $groups, $themes);
        $controller->assignTheme($this->request(['themes'=>[1,2]]));
        self::assertContains($groups[0]->getTheme(), $themes);
    }
    public function testGroupOverviewIncludesUnassignedAndAssignedGroups(): void
    {
        $list = new Liste(); $groups = $this->groups($list, 2);
        ((new Theme())->setId('4')->setLibelle('Incubateur'))->addGroupe($groups[0]);
        $controller = $this->setupController($list, $groups, [], false);
        $response = $controller->groupThemes(Request::create('/api/group-themes?liste=1'));
        $data = json_decode($response->getContent(), true);
        self::assertCount(2, $data['results']);
        self::assertSame(4, $data['results'][0]['themeId']);
        self::assertNull($data['results'][1]['themeId']);
    }
}
