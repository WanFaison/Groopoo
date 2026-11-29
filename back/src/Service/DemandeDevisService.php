<?php

namespace App\Service;

use App\Entity\DemandeDevis;
use App\Repository\DemandeDevisRepository;
use Doctrine\ORM\EntityManagerInterface;

/** Demande de devis (offre Établissement) envoyée sans compte depuis la page publique. */
final class DemandeDevisService
{
    /** Demandes acceptées par adresse IP et par heure. */
    public const LIMITE_PAR_HEURE = 5;

    public function __construct(private EntityManagerInterface $em, private DemandeDevisRepository $demandes) {}

    public function enregistrer(mixed $etablissement, mixed $membres, mixed $contact, ?string $ip, ?\DateTimeImmutable $maintenant = null): DemandeDevis
    {
        $maintenant ??= new \DateTimeImmutable();
        $etablissement = is_string($etablissement) ? trim(preg_replace('/\s+/', ' ', $etablissement)) : '';
        if ($etablissement === '') {
            throw new \InvalidArgumentException('Indiquez le nom de votre établissement.');
        }
        if (mb_strlen($etablissement) > 120) {
            throw new \InvalidArgumentException('Nom d’établissement trop long (120 caractères maximum).');
        }
        $n = is_int($membres) ? $membres : (is_string($membres) && ctype_digit(trim($membres)) ? (int) trim($membres) : 0);
        if ($n < 1 || $n > 1000000) {
            throw new \InvalidArgumentException('Indiquez un nombre de membres par an.');
        }
        $contact = is_string($contact) ? trim($contact) : '';
        if (!self::contactValide($contact)) {
            throw new \InvalidArgumentException('Indiquez une adresse e-mail ou un numéro WhatsApp valide.');
        }
        if ($this->demandes->nombreDepuis($ip, $maintenant->modify('-1 hour')) >= self::LIMITE_PAR_HEURE) {
            throw new \InvalidArgumentException('Trop de demandes envoyées : réessayez dans une heure.');
        }
        $demande = new DemandeDevis($etablissement, $n, $contact, $ip, $maintenant);
        $this->em->persist($demande);
        $this->em->flush();
        return $demande;
    }

    public static function contactValide(string $contact): bool
    {
        if (mb_strlen($contact) > 120) {
            return false;
        }
        if (str_contains($contact, '@')) {
            return filter_var($contact, FILTER_VALIDATE_EMAIL) !== false;
        }
        $chiffres = preg_replace('/[\s().-]/', '', $contact);
        return (bool) preg_match('/^\+?\d{9,15}$/', $chiffres);
    }

    /** @return array<string, mixed> */
    public static function ligne(DemandeDevis $d): array
    {
        return [
            'id' => $d->getId(), 'etablissement' => $d->getEtablissement(), 'membres' => $d->getMembres(),
            'contact' => $d->getContact(), 'date' => $d->getCreeLe()->format(\DateTimeInterface::ATOM), 'traitee' => $d->isTraitee(),
        ];
    }
}
