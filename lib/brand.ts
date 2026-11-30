export const APP_NAME = "Al Corte";
export const APP_TAGLINE = "Tus tarjetas, claras antes de cada corte.";
export const STORAGE_PREFIX = "al-corte:";

// Deben coincidir con --ac-ground de cada tema en app/globals.css (lo verifica lib/__tests__/design.test.ts).
export const alCorteThemeColors = { light: "#eef1f4", dark: "#0d1014" } as const;

export function storageKey(name: string): string {
  return `${STORAGE_PREFIX}${name}`;
}
