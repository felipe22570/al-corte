import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Mes while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "hero" }, { kind: "panel", rows: 4 }, { kind: "pair", rows: 4 }]} />;
}
