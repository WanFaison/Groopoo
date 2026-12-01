<?php

namespace App\Tests;

use App\Entity\User;
use App\Enums\Role;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Container;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorage;
use Symfony\Component\Security\Core\Authentication\Token\UsernamePasswordToken;
use Symfony\Component\Security\Core\Authorization\AuthorizationCheckerInterface;

/** Contrôleur créé à la main dans un test : compte connecté (administrateur par défaut). */
final class Connecte
{
    public static function dans(AbstractController $controleur, ?User $user = null): AbstractController
    {
        $user ??= (new User())->setUsername('admin')->setEmail('admin@example.test')->setRoles([Role::ADMIN->value]);
        $tokens = new TokenStorage();
        $tokens->setToken(new UsernamePasswordToken($user, 'api', $user->getRoles()));
        $checker = new class($user) implements AuthorizationCheckerInterface {
            public function __construct(private User $u) {}
            public function isGranted(mixed $attribute, mixed $subject = null, ?\Symfony\Component\Security\Core\Authorization\AccessDecision $accessDecision = null): bool
            {
                return is_string($attribute) && in_array($attribute, $this->u->getRoles(), true);
            }
        };
        $c = new Container();
        $c->set('security.token_storage', $tokens);
        $c->set('security.authorization_checker', $checker);
        $controleur->setContainer($c);
        return $controleur;
    }
}
