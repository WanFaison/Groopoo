import { dateHeure, pointageLabel, quand } from './jour-pointage';

describe('pointage labels', () => {
  it('converts the server time (with its time zone) to the user local time', () => {
    // 21:10 à Paris (UTC+1) = 20:10 UTC ; attendu calculé dans le fuseau du navigateur de test.
    const expected = new Date(Date.UTC(2026, 10, 17, 20, 10));
    const hh = String(expected.getHours()).padStart(2, '0');
    const dd = String(expected.getDate()).padStart(2, '0');
    expect(quand('2026-11-17T21:10:00+01:00')).toBe(`le ${dd}/11 à ${hh}:10`);
    expect(dateHeure('2026-11-17T21:10:05+01:00')).toBe(`2026-11-${dd} ${hh}:10:05`);
  });

  it('keeps accepting the old format and empty values', () => {
    expect(pointageLabel({ le: '2026-11-05 14:32', nom: 'Awa Diop' })).toBe('Pointée le 05/11 à 14:32 par Awa Diop');
    expect(quand(null)).toBe('');
  });
});
