// Les produits que le visiteur consulte deviennent ses favoris, gardés sur son appareil.
const KEY = 'agora.favorites', MAX = 8;

export function favorites(): number[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter(Number.isInteger).slice(0, MAX) : []; }
  catch { return []; }
}

export function remember(id: number) {
  if (!Number.isInteger(id) || id <= 0) return;
  try { localStorage.setItem(KEY, JSON.stringify([id, ...favorites().filter(x => x !== id)].slice(0, MAX))); }
  catch { /* stockage indisponible : pas de favoris */ }
}
