<?php

namespace App\Controller;

use App\Controller\Dto\Response\UserResponseDto;
use App\Entity\User;
use App\Repository\UserRepository;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;


class ApiLoginController extends AbstractController
{
    #[Route('/api/login', name: 'api_login', methods: ['POST'])]
    public function login(Request $request, JWTTokenManagerInterface $JWTManager, UserRepository $userRepository, UserPasswordHasherInterface $passwordHasher, \App\Service\PermissionResolver $permissions): JsonResponse
    {
        $data = $request->toArray();
        $username = $data['username'] ?? '';
        $password = $data['password'] ?? '';
        if (!is_string($username) || !is_string($password) || trim($username) === '' || $password === '') {
            return new JsonResponse(['error' => 'Invalid credentials'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        $user = $userRepository->findOneBy(['username' => $username]);
        if (!$user) {
            $user = $userRepository->findOneBy(['email' => $username]);
        }
        if ((!$user) || ($user->isArchived())) {
            return new JsonResponse(['error' => 'Invalid credentials'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        if (!$passwordHasher->isPasswordValid($user, $password)) {
            return new JsonResponse(['error' => 'Invalid credentials'], JsonResponse::HTTP_UNAUTHORIZED);
        }

        try {
            $token = $JWTManager->create($user);
            //dump($token);
        } catch (\Exception $e) {
            return new JsonResponse(['error' => 'Token creation failed'], JsonResponse::HTTP_INTERNAL_SERVER_ERROR);
        }

        $roles = [];
        foreach($user->getRoles() as $r){
            $roles[] = $r;
        }

        $dto = (new UserResponseDto())->toDto($user, $roles);
        $userDto = [
            'id'=>$dto->getId(),
            'username'=>$dto->getUsername(),
            'role'=>$dto->getRoles()[0],
            'ecole'=>$dto->getEcole(),
            'ecoleT'=>$dto->getEcoleT(),
            'prenom'=>$user->getPrenom(),
            'nom'=>$user->getNom(),
            'permissions'=>$permissions->codesOf($user),
        ];
        // Return a response, typically with a JWT or session token in real applications
        return new JsonResponse(['message' => 'Authentication successful',
                                'status' => JsonResponse::HTTP_OK,
                                'token' => $token,
                                'user' => $userDto], JsonResponse::HTTP_OK);
    
    }
}
