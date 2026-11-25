<?php

namespace App\Tests\Service;

use App\EventSubscriber\ApiTransactionSubscriber;
use App\Controller\Dto\RestResponse;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\{Request, Response};
use Symfony\Component\HttpKernel\Event\{ControllerEvent, ResponseEvent};
use Symfony\Component\HttpKernel\HttpKernelInterface;

final class ApiTransactionTest extends TestCase
{
    public function testFailedWriteRollsBackTheEntireRequest(): void
    {
        $connection = $this->createMock(Connection::class);
        $connection->expects(self::once())->method('beginTransaction');
        $connection->expects(self::once())->method('rollBack');
        $connection->expects(self::never())->method('commit');
        $em = $this->createMock(EntityManagerInterface::class);
        $em->method('getConnection')->willReturn($connection);
        $em->expects(self::once())->method('clear');
        $subscriber = new ApiTransactionSubscriber($em);
        $request = Request::create('/api/create-groupe-import', 'POST');
        $kernel = $this->createMock(HttpKernelInterface::class);
        $subscriber->begin(new ControllerEvent($kernel, static fn () => null, $request, HttpKernelInterface::MAIN_REQUEST));
        $response = RestResponse::requestResponse('Import invalide', null, 422);
        self::assertSame(422, $response->getStatusCode());
        $subscriber->finish(new ResponseEvent($kernel, $request, HttpKernelInterface::MAIN_REQUEST, $response));
    }
}
