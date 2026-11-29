import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Tarjeta while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "stats" }, { kind: "pair", rows: 4 }, { kind: "panel", rows: 3 }]} />;
}
