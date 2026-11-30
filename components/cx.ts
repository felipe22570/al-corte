/**
 * Joins class names. The app's own token names (`text-body`, `text-text-2`) would confuse tailwind-merge, so callers
 * avoid conflicting classes instead of relying on a merge.
 */
export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
