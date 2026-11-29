/** Outil gratuit sans compte (spécifications §7.4) : tout se calcule dans le navigateur. */

export const MAX_MEMBRES = 30;
export const MAX_ESSAIS = 2;
export const ROLES_TOURNANTS = ['Facilitateur', 'Rapporteur', 'Gardien du temps', 'Secrétaire'];
export const CLE_ESSAIS = 'groopoo-essais-gratuits';

export type Membre = { nom: string; role?: string };
export type GroupeLibre = { numero: number; membres: Membre[]; rapporteur?: string };

/** Noms saisis : un par ligne, ou séparés par une virgule ou un point-virgule. Doublons exacts retirés. */
export function lireNoms(texte: string): string[] {
  const vus = new Set<string>();
  return (texte ?? '').split(/[\n,;]+/).map(n => n.trim().replace(/\s+/g, ' '))
    .filter(n => n && !vus.has(n.toLocaleLowerCase('fr')) && !!vus.add(n.toLocaleLowerCase('fr')));
}

/** Raison qui empêche de former les groupes, ou null. */
export function blocage(noms: string[], nbGroupes: number, essais: number): string | null {
  if (essais >= MAX_ESSAIS) return 'Vos 2 répartitions gratuites sont utilisées.';
  if (noms.length > MAX_MEMBRES) return 'La version gratuite accepte 30 membres au maximum.';
  if (noms.length < 2) return 'Saisissez au moins 2 noms.';
  if (noms.length < nbGroupes) return 'Il faut au moins autant de membres que de groupes.';
  return null;
}

function melanger<T>(t: T[], hasard: () => number): T[] {
  const r = [...t];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

function trouver(noms: string[], cherche: string): string | undefined {
  const c = cherche.trim().toLocaleLowerCase('fr');
  return c ? noms.find(n => n.toLocaleLowerCase('fr') === c) : undefined;
}

export type Separation = 'ok' | 'introuvable' | null;

/**
 * Groupes de tailles équilibrées (écart d'un membre au plus), membres tirés au hasard.
 * Si deux personnes sont à séparer, elles finissent dans des groupes différents.
 */
export function repartir(noms: string[], nbGroupes: number, opts: { roles?: boolean; separerA?: string; separerB?: string } = {},
                         hasard: () => number = Math.random): { groupes: GroupeLibre[]; separation: Separation } {
  const tires = melanger(noms, hasard);
  const groupes: string[][] = Array.from({ length: nbGroupes }, () => []);
  tires.forEach((n, i) => groupes[i % nbGroupes].push(n));

  let separation: Separation = null;
  if (opts.separerA?.trim() || opts.separerB?.trim()) {
    const a = trouver(noms, opts.separerA ?? ''), b = trouver(noms, opts.separerB ?? '');
    if (!a || !b || a === b) {
      separation = 'introuvable';
    } else {
      const ga = groupes.findIndex(g => g.includes(a));
      const gb = groupes.findIndex(g => g.includes(b));
      if (ga === gb && nbGroupes > 1) {
        // Échange de b avec un membre d'un autre groupe : les tailles ne changent pas.
        const autre = (ga + 1 + Math.floor(hasard() * (nbGroupes - 1))) % nbGroupes;
        const k = Math.floor(hasard() * groupes[autre].length);
        const ib = groupes[ga].indexOf(b);
        [groupes[ga][ib], groupes[autre][k]] = [groupes[autre][k], groupes[ga][ib]];
      }
      separation = 'ok';
    }
  }

  return {
    separation,
    groupes: groupes.map((g, i) => ({
      numero: i + 1,
      membres: g.map((nom, j) => ({ nom, ...(opts.roles ? { role: ROLES_TOURNANTS[j % ROLES_TOURNANTS.length] } : {}) })),
    })),
  };
}

/** Texte copié : « Groupe 1 : A, B, C ». */
export function texteGroupes(groupes: GroupeLibre[]): string {
  return groupes.map(g => `Groupe ${g.numero} : ${g.membres.map(m => m.role ? `${m.nom} (${m.role})` : m.nom).join(', ')}`).join('\n');
}

export function lireEssais(): number {
  try { return Math.max(0, Number(localStorage.getItem(CLE_ESSAIS)) || 0); } catch { return 0; }
}

export function noterEssai(): number {
  const n = lireEssais() + 1;
  try { localStorage.setItem(CLE_ESSAIS, String(n)); } catch { /* stockage indisponible : le compteur reste en mémoire */ }
  return n;
}
