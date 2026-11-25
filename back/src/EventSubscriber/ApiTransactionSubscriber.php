<?php

namespace App\EventSubscriber;

use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/** Keeps each API write atomic, including repositories that flush in batches. */
final class ApiTransactionSubscriber implements EventSubscriberInterface
{
    public function __construct(private EntityManagerInterface $entityManager) {}

    public static function getSubscribedEvents(): array
    {
        return [
            KernelEvents::CONTROLLER => ['begin', -64],
            KernelEvents::RESPONSE => ['finish', 64],
            KernelEvents::EXCEPTION => [['rollback', 256], ['jsonError', -128]],
        ];
    }

    public function begin(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest() || !str_starts_with($request->getPathInfo(), '/api/')) {
            return;
        }
        foreach (['page' => [0, PHP_INT_MAX], 'limit' => [1, 250]] as $key => [$min, $max]) {
            if ($request->query->has($key)) {
                $value = filter_var($request->query->get($key), FILTER_VALIDATE_INT);
                if ($value === false || $value < $min || $value > $max) {
                    throw new BadRequestHttpException('Pagination invalide');
                }
            }
        }
        if ($request->isMethodSafe() || $request->getPathInfo() === '/api/login' || $request->getPathInfo() === '/api/etudiant-export') {
            return;
        }
        $this->entityManager->getConnection()->beginTransaction();
        $request->attributes->set('_api_transaction', true);
    }

    public function finish(ResponseEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest() || !$request->attributes->get('_api_transaction')) {
            return;
        }
        $connection = $this->entityManager->getConnection();
        $request->attributes->remove('_api_transaction');
        if ($event->getResponse()->getStatusCode() >= 400) {
            $connection->rollBack();
            $this->entityManager->clear();
        } else {
            $connection->commit();
        }
    }

    public function rollback(ExceptionEvent $event): void
    {
        $request = $event->getRequest();
        if ($event->isMainRequest() && $request->attributes->get('_api_transaction')) {
            $request->attributes->remove('_api_transaction');
            $this->entityManager->getConnection()->rollBack();
            $this->entityManager->clear();
        }
    }

    public function jsonError(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api/')) {
            return;
        }
        $error = $event->getThrowable();
        $status = $error instanceof HttpExceptionInterface ? $error->getStatusCode() : ($error instanceof \InvalidArgumentException ? 422 : 500);
        $message = $status < 500 ? $error->getMessage() : 'Une erreur interne est survenue';
        if ($status >= 500) {
            // Cause réelle conservée pour le journal du Monitoring (administrateur), jamais renvoyée à l'utilisateur.
            $event->getRequest()->attributes->set('_audit_error', mb_substr((new \ReflectionClass($error))->getShortName().' : '.$error->getMessage(), 0, 255));
        }
        $headers = $error instanceof HttpExceptionInterface ? $error->getHeaders() : [];
        $event->setResponse(new JsonResponse(['error' => $message], $status, $headers));
    }
}
