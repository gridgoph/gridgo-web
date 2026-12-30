/**
 * Resolve platform taxonomy codes to display names.
 */

import type { Taxonomy, Zone } from "@/lib/api/types";

export function categoryName(
  code: string,
  taxonomy: Taxonomy | null | undefined,
): string {
  const hit = taxonomy?.categories.find((c) => c.code === code);
  return hit?.name ?? humanizeCode(code);
}

export function zoneName(code: string, zones: Zone[] | null | undefined): string {
  const hit = zones?.find((z) => z.code === code);
  return hit?.name ?? humanizeCode(code);
}

function humanizeCode(code: string): string {
  return code.replace(/_/g, " ");
}
