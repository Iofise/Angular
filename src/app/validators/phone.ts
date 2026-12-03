/**
 * Telefon: spațiile, punctele, cratimele și parantezele se ignoră; rămân 9–15 cifre, cu un + opțional în față.
 * Întoarce numărul curățat sau null dacă nu e valid. Aceeași regulă o aplică și serverul (src/api).
 */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 30) return null;
  const compact = value.replace(/[\s.\-()]/g, '');
  return /^\+?\d{9,15}$/.test(compact) ? compact : null;
}
