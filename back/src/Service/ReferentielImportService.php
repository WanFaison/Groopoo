<?php

namespace App\Service;

use App\Entity\Annee;
use App\Entity\Ecole;
use App\Entity\Etage;
use App\Entity\Salle;
use App\Entity\Theme;
use App\Repository\AnneeRepository;
use App\Repository\EcoleRepository;
use App\Repository\EtageRepository;
use App\Repository\SalleRepository;
use App\Repository\ThemeRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Import Excel des référentiels de « Base de données » : années, organisations, thématiques, étages, salles.
 * Tout le fichier est validé avant la moindre création. Un élément déjà présent est ignoré (jamais modifié).
 */
class ReferentielImportService
{
    public const TYPES = ['annee', 'ecole', 'theme', 'etage', 'salle'];
    public const MAX_ROWS = 500;
    private const MAX_ERRORS = 15;
    private const ACCENTS = [
        'à' => 'a', 'á' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a', 'å' => 'a', 'æ' => 'ae', 'ç' => 'c',
        'è' => 'e', 'é' => 'e', 'ê' => 'e', 'ë' => 'e', 'ì' => 'i', 'í' => 'i', 'î' => 'i', 'ï' => 'i',
        'ñ' => 'n', 'ò' => 'o', 'ó' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o', 'ø' => 'o', 'œ' => 'oe',
        'ù' => 'u', 'ú' => 'u', 'û' => 'u', 'ü' => 'u', 'ý' => 'y', 'ÿ' => 'y',
    ];

    public function __construct(
        private EntityManagerInterface $em,
        private AnneeRepository $annees,
        private EcoleRepository $ecoles,
        private ThemeRepository $themes,
        private EtageRepository $etages,
        private SalleRepository $salles,
    ) {}

    /**
     * @param list<array{line?: int, libelle?: mixed, organisation?: mixed, etage?: mixed}> $rows
     * @return array{created: int, skipped: int, etagesCreated: int, skippedLabels: list<string>}
     */
    /** @param ?\App\Entity\User $responsable Responsable d'école : limité à ses organisations (null : administrateur) */
    public function import(string $type, array $rows, ?\App\Entity\User $responsable = null): array
    {
        if (!in_array($type, self::TYPES, true)) {
            throw new \InvalidArgumentException('Type d’import inconnu.');
        }
        if ($responsable && !in_array($type, ['etage', 'salle', 'theme'], true)) {
            throw new \Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException('Les organisations et les années sont importées par l’administrateur.');
        }
        if (!$rows) {
            throw new \InvalidArgumentException('Aucune ligne à importer.');
        }
        if (count($rows) > self::MAX_ROWS) {
            throw new \InvalidArgumentException('Importez au maximum '.self::MAX_ROWS.' lignes par fichier.');
        }
        $errors = [];
        $clean = [];
        foreach (array_values($rows) as $index => $row) {
            $line = is_array($row) && is_int($row['line'] ?? null) ? $row['line'] : $index + 2;
            if (!is_array($row)) {
                $errors[] = "Ligne $line : données illisibles.";
                continue;
            }
            $fields = ['libelle' => $this->text($row['libelle'] ?? null)];
            if (in_array($type, ['etage', 'salle'], true)) {
                $fields['organisation'] = $this->text($row['organisation'] ?? null);
            }
            if ($type === 'salle') {
                $fields['etage'] = $this->text($row['etage'] ?? null);
            }
            foreach ($fields as $name => $value) {
                $label = ['libelle' => $this->label($type), 'organisation' => 'organisation', 'etage' => 'étage'][$name];
                if ($value === null) {
                    $errors[] = "Ligne $line : $label illisible.";
                } elseif ($value === '') {
                    $errors[] = "Ligne $line : $label vide.";
                } elseif (mb_strlen($value) > 100) {
                    $errors[] = "Ligne $line : $label trop long (100 caractères maximum).";
                }
            }
            $clean[] = ['line' => $line] + $fields;
        }

        $schools = [];
        if (in_array($type, ['etage', 'salle'], true)) {
            $byId = []; $byName = [];
            $siennes = $responsable ? \App\Service\Perimetre::ecoleIds($responsable) : null;
            foreach ($this->ecoles->findAll() as $school) {
                // Responsable : seules ses organisations sont reconnues dans le fichier.
                if ($siennes !== null && !in_array((int) $school->getId(), $siennes, true)) continue;
                $byId[(string) $school->getId()] = $school;
                $byName[self::key((string) $school->getLibelle())][] = $school;
            }
            foreach ($clean as $row) {
                $value = $row['organisation'] ?? '';
                if ($value === '' || $value === null) continue;
                $matches = ctype_digit($value) ? (isset($byId[$value]) ? [$byId[$value]] : []) : ($byName[self::key($value)] ?? []);
                if (count($matches) !== 1) {
                    $errors[] = sprintf('Ligne %d : organisation « %s » %s.', $row['line'], $value,
                        $matches ? 'ambiguë, utilisez son N°' : 'introuvable (indiquez son N° ou son nom exact)');
                } elseif ($matches[0]->isArchived()) {
                    $errors[] = sprintf('Ligne %d : l’organisation « %s » est archivée.', $row['line'], $matches[0]->getLibelle());
                } else {
                    $schools[$row['line']] = $matches[0];
                }
            }
        }

        if ($errors) {
            // Ordre du fichier, quel que soit le contrôle qui a détecté le problème.
            $lineOf = static fn (string $e) => preg_match('/^Ligne (\d+)/', $e, $m) ? (int) $m[1] : PHP_INT_MAX;
            usort($errors, static fn (string $a, string $b) => $lineOf($a) <=> $lineOf($b));
            $shown = array_slice($errors, 0, self::MAX_ERRORS);
            $more = count($errors) - count($shown);
            throw new \InvalidArgumentException("Import impossible, rien n’a été créé :\n- ".implode("\n- ", $shown)
                .($more > 0 ? "\n… et $more autre(s) problème(s)." : ''));
        }

        return match ($type) {
            'annee', 'ecole', 'theme' => $this->importLabels($type, $clean, $responsable),
            'etage' => $this->importEtages($clean, $schools),
            'salle' => $this->importSalles($clean, $schools),
        };
    }

    private function importLabels(string $type, array $rows, ?\App\Entity\User $responsable = null): array
    {
        $repository = ['annee' => $this->annees, 'ecole' => $this->ecoles, 'theme' => $this->themes][$type];
        $existing = [];
        // Thématiques d'un responsable : doublons cherchés dans son organisation seulement, créées pour elle.
        $ecoleTheme = $type === 'theme' && $responsable ? ($responsable->getEcoles()->first() ?: null) : null;
        $existants = $ecoleTheme ? $repository->findBy(['ecole' => $ecoleTheme]) : $repository->findBy([]);
        // Archivés compris : un élément archivé n'est pas recréé en double.
        foreach ($existants as $item) {
            $existing[self::key((string) $item->getLibelle())] = true;
        }
        $created = 0; $skipped = [];
        foreach ($rows as $row) {
            $key = self::key($row['libelle']);
            if (isset($existing[$key])) {
                $skipped[] = $row['libelle'];
                continue;
            }
            $existing[$key] = true;
            $entity = match ($type) { 'annee' => new Annee(), 'ecole' => new Ecole(), 'theme' => new Theme() };
            $entity->setLibelle(self::tidy($row['libelle']))->setArchived(false);
            if ($ecoleTheme && $entity instanceof Theme) $entity->setEcole($ecoleTheme);
            $this->em->persist($entity);
            $created++;
        }
        $this->em->flush();
        return $this->result($created, $skipped);
    }

    /** @param array<int, Ecole> $schools */
    private function importEtages(array $rows, array $schools): array
    {
        $created = 0; $skipped = [];
        $known = [];
        foreach ($rows as $row) {
            $school = $schools[$row['line']];
            $known[spl_object_id($school)] ??= $this->etagesOf($school);
            $key = self::key($row['libelle']);
            if (isset($known[spl_object_id($school)][$key])) {
                $skipped[] = $row['libelle'].' ('.$school->getLibelle().')';
                continue;
            }
            $etage = (new Etage())->setLibelle(self::tidy($row['libelle']))->setEcole($school)->setArchived(false);
            $this->em->persist($etage);
            $known[spl_object_id($school)][$key] = $etage;
            $created++;
        }
        $this->em->flush();
        return $this->result($created, $skipped);
    }

    /** @param array<int, Ecole> $schools */
    private function importSalles(array $rows, array $schools): array
    {
        $created = 0; $etagesCreated = 0; $skipped = [];
        $etagesBySchool = []; $sallesBySchool = [];
        foreach ($rows as $row) {
            $school = $schools[$row['line']];
            $id = spl_object_id($school);
            $etagesBySchool[$id] ??= $this->etagesOf($school);
            if (!isset($sallesBySchool[$id])) {
                $sallesBySchool[$id] = [];
                foreach ($this->salles->findAllForEcole($school) as $salle) {
                    $sallesBySchool[$id][self::key((string) $salle->getLibelle())] = true;
                }
            }
            $roomKey = self::key($row['libelle']);
            // Comme l'ajout manuel : un nom de salle est unique dans l'organisation.
            if (isset($sallesBySchool[$id][$roomKey])) {
                $skipped[] = $row['libelle'].' ('.$school->getLibelle().')';
                continue;
            }
            $floorKey = self::key($row['etage']);
            $etage = $etagesBySchool[$id][$floorKey] ?? null;
            if (!$etage) {
                $etage = (new Etage())->setLibelle(self::tidy($row['etage']))->setEcole($school)->setArchived(false);
                $this->em->persist($etage);
                $etagesBySchool[$id][$floorKey] = $etage;
                $etagesCreated++;
            }
            $salle = (new Salle())->setLibelle(self::tidy($row['libelle']))->setEtage($etage)->setEcole($school)->setArchived(false);
            $this->em->persist($salle);
            $sallesBySchool[$id][$roomKey] = true;
            $created++;
        }
        $this->em->flush();
        return $this->result($created, $skipped, $etagesCreated);
    }

    /** @return array<string, Etage> */
    private function etagesOf(Ecole $school): array
    {
        $etages = [];
        foreach ($this->etages->findAllByEcoleUnarchived($school) as $etage) {
            $etages[self::key((string) $etage->getLibelle())] = $etage;
        }
        return $etages;
    }

    private function result(int $created, array $skipped, int $etagesCreated = 0): array
    {
        return ['created' => $created, 'skipped' => count($skipped), 'etagesCreated' => $etagesCreated, 'skippedLabels' => array_slice($skipped, 0, 20)];
    }

    private function text(mixed $value): ?string
    {
        if ($value === null) return '';
        if (is_int($value) || is_float($value)) return (string) $value;
        return is_string($value) ? trim($value) : null;
    }

    private function label(string $type): string
    {
        return ['annee' => 'année', 'ecole' => 'organisation', 'theme' => 'thématique', 'etage' => 'étage', 'salle' => 'salle'][$type];
    }

    private static function tidy(string $value): string
    {
        return preg_replace('/\s+/u', ' ', trim($value));
    }

    /** Comparaison sans casse, accents ni espaces multiples (l'ordre des mots compte : « 2025-2026 » ≠ « 2026-2025 »). */
    public static function key(string $value): string
    {
        return preg_replace('/\s+/', ' ', trim(strtr(mb_strtolower($value, 'UTF-8'), self::ACCENTS)));
    }
}
