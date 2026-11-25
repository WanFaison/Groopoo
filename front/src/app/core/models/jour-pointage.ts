/**
 * Date renvoyée par le serveur avec son fuseau (« 2026-11-17T21:10:00+01:00 »), lue dans l'heure
 * locale du navigateur. L'ancien format sans fuseau (« 2026-11-17 21:10 ») reste accepté.
 */
export function parseServerDate(valeur: string | null | undefined): Date | null {
  if (!valeur) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(valeur) ? valeur.replace(' ', 'T') : valeur;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** « le 17/11 à 20:10 » dans l'heure locale de l'utilisateur. */
export function quand(valeur: string | null | undefined): string {
  const d = parseServerDate(valeur);
  return d ? `le ${pad(d.getDate())}/${pad(d.getMonth() + 1)} à ${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
}

/** « 2026-11-17 20:10:03 » dans l'heure locale (journal du monitoring). */
export function dateHeure(valeur: string | null | undefined): string {
  const d = parseServerDate(valeur);
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : (valeur ?? '');
}

/** « Pointée le 05/11 à 14:32 par Awa Diop ». */
export function pointageLabel(p: { le: string | null | undefined, nom?: string | null }): string {
  return ['Pointée', quand(p.le), p.nom ? `par ${p.nom}` : ''].filter(Boolean).join(' ');
}
