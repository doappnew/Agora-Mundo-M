import { afterEach, beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.stubGlobal('window', {}); vi.stubGlobal('localStorage', { getItem: () => 'fr' }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('attend le SDK arrivé après 1 s, appelle init avant authenticate et réussit', async () => {
  const { piAuthenticate } = await import('../src/pi.ts');
  const calls: string[] = [];
  setTimeout(() => { (window as any).Pi = { init: () => calls.push('init'), authenticate: async (scopes: string[]) => { calls.push(`authenticate ${scopes}`); return { accessToken: 'jeton-de-test' }; } }; }, 1000);
  const result = piAuthenticate(() => {});
  await vi.advanceTimersByTimeAsync(1250);
  await expect(result).resolves.toEqual({ accessToken: 'jeton-de-test' });
  expect(calls).toEqual(['init', 'authenticate username']);
});

test('SDK absent pendant 6 s : demande d’ouvrir Pi Browser', async () => {
  const { piAuthenticate } = await import('../src/pi.ts');
  const check = expect(piAuthenticate(() => {})).rejects.toThrow('Ouvrez l’application dans Pi Browser');
  await vi.advanceTimersByTimeAsync(6250);
  await check;
});

test('une seule nouvelle tentative au chargement, puis le détail de Pi', async () => {
  const { piAuthenticate } = await import('../src/pi.ts');
  const authenticate = vi.fn().mockRejectedValue('Authentication failed.'), init = vi.fn();
  (window as any).Pi = { init, authenticate };
  const check = expect(piAuthenticate(() => {})).rejects.toThrow('Connexion refusée par Pi : Authentication failed.');
  await vi.advanceTimersByTimeAsync(2000);
  await check;
  expect(authenticate).toHaveBeenCalledTimes(2);
  expect(init).toHaveBeenCalledTimes(1);
});

test('pas de nouvelle tentative après 3 s, et aucun jeton dans le détail', async () => {
  const { piAuthenticate, errorDetail } = await import('../src/pi.ts');
  const authenticate = vi.fn().mockRejectedValue({ error: 'refus' });
  (window as any).Pi = { init: () => {}, authenticate };
  await vi.advanceTimersByTimeAsync(4000);
  await expect(piAuthenticate(() => {})).rejects.toThrow('refus');
  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(errorDetail(`jeton ${'a'.repeat(64)} invalide`)).toBe('jeton … invalide');
});

test('« username » à la connexion, « username » et « payments » au paiement', async () => {
  const { piAuthenticate, piAuthorisePayments } = await import('../src/pi.ts');
  const authenticate = vi.fn().mockResolvedValue({ accessToken: 'jeton-de-test' }), onIncomplete = () => {};
  (window as any).Pi = { init: () => {}, authenticate };
  await piAuthenticate(onIncomplete);
  await piAuthorisePayments(onIncomplete);
  expect(authenticate.mock.calls).toEqual([[['username'], onIncomplete], [['username', 'payments'], onIncomplete]]);
});

test('droit de paiement refusé : message clair', async () => {
  const { piAuthorisePayments } = await import('../src/pi.ts');
  (window as any).Pi = { init: () => {}, authenticate: vi.fn().mockRejectedValue('Authentication failed.') };
  await vi.advanceTimersByTimeAsync(4000);
  await expect(piAuthorisePayments(() => {})).rejects.toThrow('Les paiements Pi ne sont pas activés');
});
