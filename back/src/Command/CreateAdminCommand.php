<?php

namespace App\Command;

use App\Enums\Role;
use App\Repository\UserRepository;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:create-admin', description: 'Créer le premier administrateur sans inscription publique')]
final class CreateAdminCommand extends Command
{
    public function __construct(private UserRepository $users)
    {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $username = $io->ask('Identifiant', 'admin');
        if (!is_string($username) || trim($username) === '' || strlen($username) > 100 || $this->users->findOneBy(['username' => $username])) {
            $io->error('Identifiant invalide ou déjà utilisé. Aucun compte modifié.');
            return Command::FAILURE;
        }
        $email = $io->ask('Email', null, static function ($email): string {
            if (!is_string($email) || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 60) {
                throw new \RuntimeException('Email invalide');
            }
            return $email;
        });
        if ($this->users->findOneBy(['email' => $email])) {
            $io->error('Cet email est déjà utilisé. Aucun compte modifié.');
            return Command::FAILURE;
        }
        $password = $io->askHidden('Mot de passe', static function ($password): string {
            if (!is_string($password) || strlen($password) < 6) {
                throw new \RuntimeException('Saisissez au moins 6 caractères');
            }
            return $password;
        });
        $user = $this->users->createUser($password, $email, 'Local', 'Admin');
        $user->setUsername(trim($username))->setArchived(false)->addRole(Role::ADMIN);
        $this->users->addOrUpdate($user);
        $io->success('Compte administrateur créé : '.$user->getUsername());
        return Command::SUCCESS;
    }
}
