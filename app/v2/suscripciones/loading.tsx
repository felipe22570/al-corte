import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Suscripciones while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "hero" }, { kind: "panel", rows: 4 }, { kind: "panel", rows: 3 }]} />;
}
