<?php

namespace App\EventSubscriber;

use App\Entity\{Classe, Ecole, Etage, Etudiant, Groupe, Jour, Jury, Liste, Salle, User};
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Security\Core\Authentication\Token\Storage\TokenStorageInterface;

/** Resolve access from the authenticated user, never a role or coach supplied by the client. */
final class ApiScopeSubscriber implements EventSubscriberInterface
{
    private const RESOURCES = [
        'ecole' => Ecole::class, 'liste' => Liste::class, 'groupe' => Groupe::class,
        'jour' => Jour::class, 'jury' => Jury::class, 'etudiant' => Etudiant::class,
        'classe' => Classe::class, 'etage' => Etage::class, 'salle' => Salle::class,
        'coach' => User::class, 'rotation' => \App\Entity\Rotation::class,
    ];

    public function __construct(private TokenStorageInterface $tokens, private EntityManagerInterface $em) {}

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::CONTROLLER => ['check', 0]];
    }

    public function check(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        $user = $this->tokens->getToken()?->getUser();
        if (!$event->isMainRequest() || !str_starts_with($request->getPathInfo(), '/api/') || !$user instanceof User || $request->isMethod('OPTIONS')) {
            return;
        }
        $admin = in_array('ROLE_ADMIN', $user->getRoles(), true);
        $coach = in_array('ROLE_COACH', $user->getRoles(), true) && !$admin && !in_array('ROLE_ECOLE_ADMIN', $user->getRoles(), true);
        $path = $request->getPathInfo();
        if ($coach && in_array($path, ['/api/liste', '/api/all-groupe', '/api/etd-groupe'], true)) {
            $request->query->set('coach', $user->getId());
        }
        // School-scoped catalogue queries must never fall back to all schools.
        if (!$admin && in_array($path, ['/api/liste', '/api/filiere', '/api/classe', '/api/all-etage', '/api/liste-etage', '/api/liste-salle', '/api/get-salle', '/api/all-coach', '/api/liste-coach'], true) && !$request->query->getInt('ecole') && !$request->query->getInt('liste')) {
            $school = $user->getEcoles()->first();
            if (!$school) {
                throw new AccessDeniedHttpException('Aucune école attribuée à ce compte');
            }
            $request->query->set('ecole', $school->getId());
        }
        $data = $request->getContent() !== '' ? $request->toArray() : [];
        foreach (self::RESOURCES as $field => $class) {
            foreach ([$request->query->get($field), $request->attributes->get($field), $data[$field] ?? null] as $id) {
                if ($path === '/api/add-user' && $field === 'ecole' && is_array($id)) {
                    foreach ($id as $schoolId) {
                        $this->checkId(Ecole::class, $schoolId, $user, $admin);
                    }
                    continue;
                }
                if ($id === null || $id === '' || $id === 0 || $id === '0') {
                    continue;
                }
                $this->checkId($class, $id, $user, $admin);
            }
        }
        foreach (['notes' => Groupe::class, 'absences' => Etudiant::class, 'coachs' => User::class, 'salles' => Salle::class] as $field => $class) {
            if (!isset($data[$field])) {
                continue;
            }
            if (!is_array($data[$field])) {
                throw new BadRequestHttpException('Liste invalide : '.$field);
            }
            foreach ($data[$field] as $row) {
                $entity = $this->checkId($class, is_array($row) ? ($row['id'] ?? null) : null, $user, $admin);
                $group = $entity instanceof Etudiant ? $entity->getGroupe() : $entity;
                if ($coach && $group instanceof Groupe && !$this->canEvaluate($user, $group)) {
                    throw new AccessDeniedHttpException('Ce groupe ne vous est pas attribué');
                }
            }
        }
        if (isset($data['etdForm']['classe'])) {
            $this->checkId(Classe::class, $data['etdForm']['classe'], $user, $admin);
        }
    }

    private function checkId(string $class, mixed $id, User $user, bool $admin): object
    {
        if (filter_var($id, FILTER_VALIDATE_INT) === false || (int) $id < 1) {
            throw new BadRequestHttpException('Identifiant invalide');
        }
        $entity = $this->em->getRepository($class)->find((int) $id);
        if (!$entity) {
            throw new NotFoundHttpException('Ressource introuvable');
        }
        if ($admin || ($entity instanceof User && $entity->getId() === $user->getId())) {
            return $entity;
        }
        $school = match (true) {
            $entity instanceof Ecole => $entity,
            $entity instanceof Liste, $entity instanceof Etage, $entity instanceof Classe => $entity->getEcole(),
            $entity instanceof Groupe, $entity instanceof Jour, $entity instanceof Jury, $entity instanceof \App\Entity\Rotation => $entity->getListe()?->getEcole(),
            $entity instanceof Salle => $entity->getEtage()?->getEcole(),
            $entity instanceof Etudiant => $entity->getClasse()?->getEcole(),
            default => null,
        };
        foreach ($user->getEcoles() as $allowed) {
            if ($school?->getId() === $allowed->getId() || ($entity instanceof User && $entity->getEcoles()->contains($allowed))) {
                return $entity;
            }
        }
        throw new AccessDeniedHttpException('Cette ressource appartient à une autre école');
    }

    private function canEvaluate(User $user, Groupe $group): bool
    {
        if ($group->getCoach()?->getId() === $user->getId()) {
            return true;
        }
        foreach ($group->getJury()?->getCoaches() ?? [] as $member) {
            if ($member->getId() === $user->getId()) {
                return true;
            }
        }
        return false;
    }
}
