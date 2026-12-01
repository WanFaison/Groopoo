<?php
namespace App\Service;

use App\Enums\Role;
use App\Entity\Ecole;
use App\Repository\{UserRepository, EcoleRepository};
use Doctrine\ORM\EntityManagerInterface;

final class UserImportService
{
    public const MAX_ROWS = 200;
    public function __construct(private UserRepository $users, private EcoleRepository $schools, private EntityManagerInterface $em) {}

    /** @param ?\App\Entity\User $responsable Responsable d'école : coachs et visiteurs de ses organisations (null : administrateur) */
    public function import(array $rows, ?\App\Entity\User $responsable = null): array
    {
        $siennes = $responsable ? \App\Service\Perimetre::ecoleIds($responsable) : null;
        if (!$rows || count($rows) > self::MAX_ROWS) throw new \InvalidArgumentException('Importez entre 1 et 200 utilisateurs par fichier.');
        $schools = $this->schools->findAll();
        $nameKey = static fn (string $name) => mb_strtolower(preg_replace('/\s+/u', ' ', trim($name)));
        $newSchools = [];
        $byId = []; $byName = [];
        foreach ($schools as $school) {
            $byId[(string)$school->getId()] = $school;
            $byName[$nameKey($school->getLibelle())][] = $school;
        }
        $plan = []; $emails = [];
        foreach (array_values($rows) as $index=>$row) {
            $line = is_array($row) && is_int($row['line'] ?? null) && $row['line'] >= 2 ? $row['line'] : $index + 2;
            $fail = static fn (string $message) => new \InvalidArgumentException('Ligne '.$line.' : '.$message);
            if (!is_array($row)) throw $fail('données utilisateur invalides.');
            foreach (['nom'=>50, 'prenom'=>50, 'email'=>60, 'profil'=>80] as $field=>$max) {
                if (!is_string($row[$field] ?? null) || trim($row[$field]) === '' || mb_strlen(trim($row[$field])) > $max) throw $fail('champ '.$field.' vide ou trop long.');
                $row[$field] = trim($row[$field]);
            }
            $email = mb_strtolower($row['email']);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw $fail('adresse email invalide.');
            if (isset($emails[$email]) || $this->users->findOneBy(['email'=>$email])) throw $fail('cet email existe déjà : '.$email.'.');
            $emails[$email] = true;
            $roleKey = preg_replace('/[^a-z]/', '', strtolower(iconv('UTF-8', 'ASCII//TRANSLIT', $row['profil'])));
            $role = match ($roleKey) {
                'responsabledecole', 'responsableecole', 'ecoleadmin', 'roleecoleadmin' => Role::ECOLE_ADMIN,
                'coach', 'rolecoach' => Role::COACH,
                'visiteur', 'rolevisiteur' => Role::VISITEUR,
                default => null,
            };
            if (!$role) throw $fail('profil autorisé : Responsable d’école, Coach ou Visiteur.');
            if ($responsable && !in_array($role, \App\Service\Perimetre::PROFILS_GERABLES, true)) throw $fail('vous pouvez importer des coachs ou des visiteurs.');
            $organisation = $row['organisations'] ?? '';
            $telephone = $row['telephone'] ?? '';
            if (!is_string($organisation) || !is_string($telephone) || mb_strlen(trim($telephone)) > 20) throw $fail('organisations ou téléphone invalides.');
            $assigned = [];
            foreach (preg_split('/[;|]/', $organisation, -1, PREG_SPLIT_NO_EMPTY) as $name) {
                $name = trim($name);
                if ($name === '') continue;
                if (mb_strlen($name) > 100) throw $fail('le nom de l’organisation ne doit pas dépasser 100 caractères.');
                if (ctype_digit($name)) {
                    $matches = isset($byId[$name]) ? [$byId[$name]] : [];
                    if (!$matches) throw $fail('ID d’organisation inconnu : '.$name.'. Utilisez un nom pour créer une organisation.');
                } else {
                    $key = $nameKey($name);
                    $matches = $byName[$key] ?? [];
                    if (!$matches && $responsable) throw $fail('organisation inconnue « '.$name.' » : indiquez la vôtre.');
                    if (!$matches) {
                        $school = (new Ecole())->setLibelle(preg_replace('/\s+/u', ' ', $name))->setArchived(false);
                        $newSchools[$key] = $school;
                        $byName[$key] = $matches = [$school];
                    }
                }
                if (count($matches) !== 1) throw $fail('organisation ambiguë « '.$name.' ». Utilisez son ID dans la feuille Organisations.');
                $school = $matches[0];
                if ($siennes !== null && !in_array((int) $school->getId(), $siennes, true)) throw $fail('l’organisation « '.$school->getLibelle().' » n’est pas la vôtre.');
                if ($school->isArchived()) throw $fail('l’organisation « '.$school->getLibelle().' » est archivée. Réactivez-la avant de l’utiliser.');
                $assigned[spl_object_id($school)] = $school;
            }
            // Responsable : sans organisation indiquée, le compte est rattaché à la sienne.
            if (!$assigned && $responsable && ($sienne = $responsable->getEcoles()->first())) $assigned[spl_object_id($sienne)] = $sienne;
            if (!$assigned && $role !== Role::VISITEUR) throw $fail('au moins une organisation est requise pour ce profil.');
            $plan[] = ['nom'=>$row['nom'], 'prenom'=>$row['prenom'], 'email'=>$email, 'role'=>$role, 'schools'=>$assigned, 'telephone'=>trim($telephone)];
        }
        // Validate the entire file before creating anything. The API transaction keeps writes atomic.
        foreach ($newSchools as $school) $this->em->persist($school);
        // Chaque mot de passe est chiffré avec bcrypt (environ 0,7 s) : 48 comptes dépassent la limite PHP de 30 s.
        // On accorde un délai proportionnel au fichier (200 comptes maximum) au lieu d'affaiblir le chiffrement.
        if (function_exists('set_time_limit')) {
            @set_time_limit(60 + 3 * count($plan));
        }
        $credentials = []; $issuedNames = [];
        $usernameKey = static fn (string $name) => mb_strtolower(iconv('UTF-8', 'ASCII//TRANSLIT', $name));
        foreach ($plan as $row) {
            $password = bin2hex(random_bytes(10));
            $user = $this->users->createUser($password, $row['email'], $row['nom'], $row['prenom']);
            $base = $user->getUsername(); $username = $base; $suffix = 1;
            while (isset($issuedNames[$usernameKey($username)]) || $this->users->findOneBy(['username'=>$username])) $username = $base.$suffix++;
            $issuedNames[$usernameKey($username)] = true;
            $user->setUsername($username)->setArchived(false)->addRole($row['role']);
            if ($row['telephone'] !== '') $user->setTelephone($row['telephone']);
            foreach ($row['schools'] as $school) $user->addEcole($school);
            $this->em->persist($user);
            $credentials[] = ['nom'=>$row['nom'], 'prenom'=>$row['prenom'], 'email'=>$row['email'], 'profil'=>$row['role']->value, 'username'=>$username, 'initialPassword'=>$password];
        }
        $this->em->flush();
        return $credentials;
    }
}
