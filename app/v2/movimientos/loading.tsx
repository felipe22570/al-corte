import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Movimientos while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 1 }, { kind: "panel", rows: 8 }]} />;
}
