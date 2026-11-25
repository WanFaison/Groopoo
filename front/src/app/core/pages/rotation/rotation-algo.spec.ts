import { evaluer, maxSeancesStrict, planifier, taillesSousGroupes } from './rotation-algo';

/** Générateur pseudo-aléatoire reproductible pour les tests. */
function graine(seed: number): () => number {
  return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
}

describe('rotation-algo', () => {
  it('découpe en sous-groupes de tailles égales à un membre près', () => {
    expect(taillesSousGroupes(12, 4)).toEqual([4, 4, 4]);
    expect(taillesSousGroupes(13, 4)).toEqual([4, 3, 3, 3]);
    expect(taillesSousGroupes(7, 3)).toEqual([3, 2, 2]);
  });

  it('borne de la règle stricte : ⌊(n − 1) / (T − 1)⌋, et 1 seule séance s’il y a moins de sous-groupes que de membres par sous-groupe', () => {
    expect(maxSeancesStrict(12, 3)).toBe(5);
    expect(maxSeancesStrict(16, 4)).toBe(5);
    expect(maxSeancesStrict(12, 4)).toBe(1);
  });

  it('chaque séance contient chaque membre une fois ; aucune paire ne se répète quand c’est faisable', () => {
    const p = planifier(12, 3, 3, [], { random: graine(1) });
    expect(p.seances.length).toBe(3);
    for (const s of p.seances) expect(s.flat().sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
    expect(p.repetitions).toBe(0);
    expect(p.moyenneRencontres).toBe(6);
  });

  it('au-delà de la borne stricte, réduit les répétitions au minimum trouvé', () => {
    const p = planifier(6, 4, 3, [], { random: graine(2) });
    expect(maxSeancesStrict(6, 3)).toBe(1);
    // 4 séances × 6 paires = 24 rencontres pour 15 paires possibles : au moins 9 répétitions.
    expect(p.repetitions).toBeGreaterThanOrEqual(9);
    expect(p.repetitions).toBeLessThanOrEqual(10);
  });

  it('ne réunit jamais une paire à garder séparée quand une solution existe', () => {
    const p = planifier(12, 4, 4, [[0, 1], [2, 3]], { random: graine(3) });
    expect(p.separesReunis).toBe(0);
    expect(evaluer(12, p.seances, [[0, 1]]).separesReunis).toBe(0);
  });

  it('cas serré : 16 membres, groupes de 4, 4 séances, sans aucune répétition', () => {
    const p = planifier(16, 4, 4, [], { random: graine(5) });
    expect(p.repetitions).toBe(0);
    expect(p.moyenneRencontres).toBe(12);
  });

  it('12 membres en groupes de 4 : 6 répétitions au minimum sur 3 séances (3 sous-groupes seulement)', () => {
    const p = planifier(12, 3, 4, [], { random: graine(6) });
    expect(p.repetitions).toBe(6);
  });

  it('reste rapide pour un coach de 60 membres sur 6 séances', () => {
    const t = performance.now();
    const p = planifier(60, 6, 4, [], { random: graine(4) });
    expect(performance.now() - t).toBeLessThan(2000);
    expect(p.repetitions).toBe(0);
  });
});
