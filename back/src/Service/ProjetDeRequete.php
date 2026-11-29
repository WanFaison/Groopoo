<?php

namespace App\Service;

use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\Request;

/**
 * Projet (liste) visé par une requête de l'API : identifiant « liste », ou retrouvé depuis un groupe,
 * une journée, un jury, une rotation, un membre, ou les groupes d'une saisie de notes.
 * Utilisé par le journal d'audit et par le contrôle des projets verrouillés.
 */
final class ProjetDeRequete
{
    private const REQUETES = [
        'groupe' => 'SELECT liste_id FROM groupe WHERE id = ?',
        'jour' => 'SELECT liste_id FROM jour WHERE id = ?',
        'jury' => 'SELECT liste_id FROM jury WHERE id = ?',
        'rotation' => 'SELECT liste_id FROM rotation WHERE id = ?',
        'etudiant' => 'SELECT g.liste_id FROM etudiant e JOIN groupe g ON g.id = e.groupe_id WHERE e.id = ?',
    ];

    public function __construct(private Connection $connection) {}

    public function projet(Request $request): ?int
    {
        $data = [];
        try {
            $data = $request->getContent() !== '' ? $request->toArray() : [];
        } catch (\Throwable) {
        }
        $entier = static fn (mixed $v): ?int => is_scalar($v) && ($id = filter_var($v, FILTER_VALIDATE_INT)) && $id > 0 ? $id : null;
        $valeur = static function (string $champ) use ($request, $data, $entier): ?int {
            foreach ([$request->query->get($champ), $request->attributes->get($champ), $data[$champ] ?? null] as $v) {
                if ($id = $entier($v)) return $id;
            }
            return null;
        };
        if ($id = $valeur('liste')) {
            return $id;
        }
        foreach (self::REQUETES as $champ => $sql) {
            if (($id = $valeur($champ)) && ($liste = $this->lire($sql, $id))) {
                return $liste;
            }
        }
        // Saisie des notes : {"notes": [{"id": <groupe>, "note": …}, …]}
        if (is_array($data['notes'] ?? null) && ($id = $entier($data['notes'][0]['id'] ?? null))) {
            return $this->lire(self::REQUETES['groupe'], $id);
        }
        return null;
    }

    private function lire(string $sql, int $id): ?int
    {
        try {
            $liste = $this->connection->fetchOne($sql, [$id]);
            return $liste ? (int) $liste : null;
        } catch (\Throwable) {
            return null;
        }
    }
}
