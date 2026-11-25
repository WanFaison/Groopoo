import { NotifyService } from './notify.service';

describe('NotifyService messages', () => {
  const fallback = 'Une erreur est survenue.';
  it('prefers the API message, then explains offline or forbidden errors', () => {
    expect(NotifyService.message({ status: 422, error: { error: 'Email invalide' } }, fallback)).toBe('Email invalide');
    expect(NotifyService.message({ status: 400, error: { message: 'Données invalides' } }, fallback)).toBe('Données invalides');
    expect(NotifyService.message({ status: 0, error: null }, fallback)).toContain('injoignable');
    expect(NotifyService.message({ status: 403, error: {} }, fallback)).toContain('permission');
  });
  it('falls back instead of showing technical text', () => {
    expect(NotifyService.message({ status: 500, error: '<br /> <b>Fatal</b>', message: 'Http failure response for /api/x: 500' }, fallback)).toBe(fallback);
    expect(NotifyService.message('Texte direct', fallback)).toBe('Texte direct');
    expect(NotifyService.message(undefined, fallback)).toBe(fallback);
  });
});
