<?php

namespace App\Controller;

use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Connexion › « Mot de passe oublié ? » : prévient l'administrateur.
 * La demande est inscrite au journal (Monitoring, action « Mot de passe oublié ») avec l'identifiant saisi ;
 * l'administrateur réinitialise ensuite le mot de passe depuis Utilisateurs & rôles.
 */
class MotDePasseOublieController extends AbstractController
{
    /** Demandes acceptées par adresse IP et par heure. */
    public const LIMITE_PAR_HEURE = 5;

    #[Route('/api/public/mot-de-passe-oublie', name: 'api_mot_de_passe_oublie', methods: ['POST'])]
    public function prevenir(Request $request, Connection $connection): JsonResponse
    {
        try {
            $identifiant = $request->toArray()['identifiant'] ?? null;
        } catch (\Throwable) {
            $identifiant = null;
        }
        $identifiant = is_string($identifiant) ? trim($identifiant) : '';
        if ($identifiant === '' || mb_strlen($identifiant) > 100) {
            return new JsonResponse(['error' => 'Saisissez votre identifiant ou votre e-mail.'], JsonResponse::HTTP_UNPROCESSABLE_ENTITY);
        }
        try {
            $recentes = (int) $connection->fetchOne(
                'SELECT COUNT(*) FROM audit_log WHERE route = ? AND ip = ? AND created_at >= ?',
                ['api_mot_de_passe_oublie', $request->getClientIp(), (new \DateTime('-1 hour'))->format('Y-m-d H:i:s')]
            );
        } catch (\Throwable) {
            $recentes = 0;
        }
        if ($recentes >= self::LIMITE_PAR_HEURE) {
            return new JsonResponse(['error' => 'Trop de demandes envoyées : réessayez dans une heure.'], JsonResponse::HTTP_TOO_MANY_REQUESTS);
        }
        // Repris par le journal d'audit (AuditLogSubscriber) : identifiant et message de la demande.
        $request->attributes->set('_audit_username', mb_substr($identifiant, 0, 100));
        $request->attributes->set('_audit_message', 'Demande de réinitialisation du mot de passe');
        // Même réponse que le compte existe ou non : on ne révèle pas les identifiants.
        return new JsonResponse(['message' => 'Demande envoyée à l’administrateur.', 'status' => 202], JsonResponse::HTTP_ACCEPTED);
    }
}
