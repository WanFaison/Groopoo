/**
 * Rotation sans répétition (spécifications §7.1) — problème du « social golfer ».
 * Pour chaque séance : plusieurs départs aléatoires, puis amélioration locale par échanges de deux membres
 * entre sous-groupes tant que le coût baisse. Coût = Σ (paires déjà réunies × 10) + 1 000 par paire interdite réunie.
 * Le planning complet est recommencé plusieurs fois ; on garde celui qui a le moins de répétitions.
 */

export type Planning = {
  /** seances[s][g] = indices (dans la liste des membres) du sous-groupe g de la séance s. */
  seances: number[][][];
  /** Rencontres répétées : Σ sur les paires de max(0, nombre de rencontres − 1). */
  repetitions: number;
  /** Paires « à garder séparées » réunies au moins une fois. */
  separesReunis: number;
  /** Personnes différentes rencontrées, en moyenne. */
  moyenneRencontres: number;
};

export type Options = { departs?: number; essais?: number; random?: () => number };

/** Tailles des sous-groupes : ⌈n/T⌉ groupes, de tailles égales à un membre près (jamais un membre seul). */
export function taillesSousGroupes(n: number, taille: number): number[] {
  if (n <= 0) return [];
  const k = Math.max(1, Math.ceil(n / taille));
  const base = Math.floor(n / k), plus = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < plus ? 1 : 0));
}

/**
 * Nombre maximal de séances où la règle stricte peut tenir (borne supérieure).
 * Spécifications : ⌊(n − 1) / (T − 1)⌋. S'y ajoute une condition : si une séance compte moins de sous-groupes
 * que de membres par sous-groupe, dès la 2e séance un sous-groupe réunit forcément deux membres déjà ensemble
 * (principe des tiroirs) ; la règle ne tient alors que pour 1 séance.
 */
export function maxSeancesStrict(n: number, taille: number): number {
  if (taille <= 1 || n < 2) return 0;
  const tailles = taillesSousGroupes(n, taille);
  if (tailles.length < Math.max(...tailles)) return 1;
  return Math.floor((n - 1) / (taille - 1));
}

function melanger<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function decouper(ordre: number[], tailles: number[]): number[][] {
  const out: number[][] = [];
  let i = 0;
  for (const t of tailles) { out.push(ordre.slice(i, i + t)); i += t; }
  return out;
}

/** Une séance : meilleur découpage trouvé compte tenu des rencontres passées (poids) et des paires interdites. */
function seance(n: number, tailles: number[], poids: Float64Array, departs: number, random: () => number): number[][] {
  const w = (a: number, b: number) => poids[a * n + b];
  let meilleur: number[][] = [];
  let meilleurCout = Infinity;
  for (let d = 0; d < departs; d++) {
    const groupes = decouper(melanger(Array.from({ length: n }, (_, i) => i), random), tailles);
    let ameliore = true;
    while (ameliore) {
      ameliore = false;
      for (let ga = 0; ga < groupes.length; ga++) {
        for (let gb = ga + 1; gb < groupes.length; gb++) {
          const A = groupes[ga], B = groupes[gb];
          for (let ia = 0; ia < A.length; ia++) {
            for (let ib = 0; ib < B.length; ib++) {
              const a = A[ia], b = B[ib];
              let delta = 0;
              for (const x of A) if (x !== a) delta += w(b, x) - w(a, x);
              for (const y of B) if (y !== b) delta += w(a, y) - w(b, y);
              if (delta < -1e-9) { A[ia] = b; B[ib] = a; ameliore = true; }
            }
          }
        }
      }
    }
    let cout = 0;
    for (const g of groupes) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) cout += w(g[i], g[j]);
    if (cout < meilleurCout) { meilleurCout = cout; meilleur = groupes.map(g => [...g]); }
    if (meilleurCout === 0) break;
  }
  return meilleur;
}

/**
 * Recuit simulé sur tout le planning (recommandé par les spécifications pour les cas serrés) :
 * échange de deux membres de sous-groupes différents dans une séance tirée au hasard ; on accepte
 * une dégradation avec une probabilité qui décroît. Coût = répétitions × 10 + paires interdites réunies × 1 000.
 */
function recuit(n: number, seances: number[][][], interdit: Uint8Array, iterations: number, random: () => number): number[][][] {
  const M = new Uint16Array(n * n);
  for (const s of seances) for (const g of s) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { M[g[i] * n + g[j]]++; M[g[j] * n + g[i]]++; }
  const coutPaire = (a: number, b: number, m: number) => Math.max(0, m - 1) * 10 + (interdit[a * n + b] && m > 0 ? 1000 : 0);
  let cout = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) cout += coutPaire(a, b, M[a * n + b]);
  let meilleurCout = cout;
  let meilleur = seances.map(s => s.map(g => [...g]));
  if (cout === 0 || seances.length === 0 || seances[0].length < 2) return meilleur;
  /** Variation du coût si la paire (a, x) gagne d (±1) rencontre. */
  const varPaire = (a: number, x: number, d: number) => { const m = M[a * n + x]; return coutPaire(a, x, m + d) - coutPaire(a, x, m); };
  let T = 4;
  const refroidissement = Math.pow(0.02 / T, 1 / Math.max(1, iterations));
  for (let it = 0; it < iterations; it++, T *= refroidissement) {
    const s = seances[Math.floor(random() * seances.length)];
    const ga = Math.floor(random() * s.length);
    let gb = Math.floor(random() * (s.length - 1)); if (gb >= ga) gb++;
    const A = s[ga], B = s[gb];
    const ia = Math.floor(random() * A.length), ib = Math.floor(random() * B.length);
    const a = A[ia], b = B[ib];
    let delta = 0;
    for (const x of A) if (x !== a) delta += varPaire(a, x, -1) + varPaire(b, x, +1);
    for (const y of B) if (y !== b) delta += varPaire(b, y, -1) + varPaire(a, y, +1);
    if (delta <= 0 || random() < Math.exp(-delta / T)) {
      for (const x of A) if (x !== a) { M[a * n + x]--; M[x * n + a]--; M[b * n + x]++; M[x * n + b]++; }
      for (const y of B) if (y !== b) { M[b * n + y]--; M[y * n + b]--; M[a * n + y]++; M[y * n + a]++; }
      A[ia] = b; B[ib] = a;
      cout += delta;
      if (cout < meilleurCout) {
        meilleurCout = cout;
        meilleur = seances.map(x => x.map(g => [...g]));
        if (cout === 0) break;
      }
    }
  }
  return meilleur;
}

/** Évalue un planning (répétitions, paires séparées réunies, rencontres moyennes). */
export function evaluer(n: number, seances: number[][][], separes: [number, number][] = []): Omit<Planning, 'seances'> {
  const rencontres = new Uint16Array(n * n);
  for (const s of seances) for (const g of s) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    rencontres[g[i] * n + g[j]]++; rencontres[g[j] * n + g[i]]++;
  }
  let repetitions = 0, distincts = 0;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const r = rencontres[a * n + b];
    if (r > 0) distincts++;
    if (a < b && r > 1) repetitions += r - 1;
  }
  const separesReunis = separes.filter(([a, b]) => rencontres[a * n + b] > 0).length;
  return { repetitions, separesReunis, moyenneRencontres: n ? distincts / n : 0 };
}

/**
 * Planning de S séances pour n membres (indices 0..n−1), sous-groupes d'environ « taille » membres.
 * separes : paires d'indices à ne jamais réunir si c'est possible.
 */
export function planifier(n: number, nbSeances: number, taille: number, separes: [number, number][] = [], options: Options = {}): Planning {
  const random = options.random ?? Math.random;
  const grand = n > 60;
  const departs = options.departs ?? (grand ? 10 : 25);
  const essais = options.essais ?? (grand ? 5 : 12);
  const tailles = taillesSousGroupes(n, taille);
  let meilleur: Planning | null = null;
  for (let e = 0; e < essais; e++) {
    const poids = new Float64Array(n * n);
    for (const [a, b] of separes) { poids[a * n + b] += 1000; poids[b * n + a] += 1000; }
    const seances: number[][][] = [];
    for (let s = 0; s < nbSeances; s++) {
      const groupes = seance(n, tailles, poids, departs, random);
      for (const g of groupes) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        poids[g[i] * n + g[j]] += 10; poids[g[j] * n + g[i]] += 10;
      }
      seances.push(groupes);
    }
    // Cas serrés : amélioration de tout le planning par recuit simulé.
    let final = seances;
    const premier = evaluer(n, seances, separes);
    if (premier.repetitions > 0 || premier.separesReunis > 0) {
      const interdit = new Uint8Array(n * n);
      for (const [a, b] of separes) { interdit[a * n + b] = 1; interdit[b * n + a] = 1; }
      final = recuit(n, seances, interdit, Math.min(150_000, 4_000 * nbSeances * Math.max(1, Math.ceil(n / 10))), random);
    }
    const p: Planning = { seances: final, ...evaluer(n, final, separes) };
    if (!meilleur || p.separesReunis < meilleur.separesReunis
        || (p.separesReunis === meilleur.separesReunis && p.repetitions < meilleur.repetitions)) meilleur = p;
    if (meilleur.repetitions === 0 && meilleur.separesReunis === 0) break;
  }
  return meilleur ?? { seances: [], repetitions: 0, separesReunis: 0, moyenneRencontres: 0 };
}
