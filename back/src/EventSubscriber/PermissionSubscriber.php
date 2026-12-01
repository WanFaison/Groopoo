<?php

namespace App\EventSubscriber;

use App\Entity\User;
use App\Enums\Permission;
use App\Enums\Role;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorageInterface;

/**
 * Applique les permissions octroyées par l'administrateur aux routes d'écriture de l'API.
 * Une écriture non rattachée à une permission reste réservée aux administrateurs et responsables d'école.
 */
final class PermissionSubscriber implements EventSubscriberInterface
{
    /** Écritures ouvertes à tout compte connecté (son propre profil, export de sélection). */
    private const OPEN_WRITES = ['api_login', 'api_modif_user', 'api_etudiant_export', 'api_demande_devis', 'api_mot_de_passe_oublie', 'api_inscription'];

    public function __construct(private TokenStorageInterface $tokens, private ?\App\Service\PermissionResolver $resolver = null) {}

    public static function getSubscribedEvents(): array
    {
        // Avant ApiScopeSubscriber (priorité 0) : inutile de vérifier les ressources d'une action interdite.
        return [KernelEvents::CONTROLLER => ['check', 10]];
    }

    public function check(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        $user = $this->tokens->getToken()?->getUser();
        if (!$event->isMainRequest() || !str_starts_with($request->getPathInfo(), '/api/') || !$user instanceof User) {
            return;
        }
        if ($request->isMethodSafe() || $user->isGlobalAdmin()) {
            return;
        }
        $route = $request->attributes->get('_route');
        $permission = Permission::forRequest($route, $request);
        if ($permission) {
            if (!($this->resolver ? $this->resolver->has($user, $permission) : $user->hasPermission($permission))) {
                throw new AccessDeniedHttpException('Permission requise : '.$permission->label());
            }
            return;
        }
        if (!in_array($route, self::OPEN_WRITES, true) && !in_array(Role::ECOLE_ADMIN->value, $user->getRoles(), true)) {
            throw new AccessDeniedHttpException('Action réservée aux responsables');
        }
    }
}
