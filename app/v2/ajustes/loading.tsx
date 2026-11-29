import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Ajustes while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "panel", rows: 3 }, { kind: "panel", rows: 2 }, { kind: "panel", rows: 3 }, { kind: "pair", rows: 3 }]} />;
}
