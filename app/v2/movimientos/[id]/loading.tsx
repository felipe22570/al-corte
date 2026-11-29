import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Movimiento while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "hero" }, { kind: "panel", rows: 5 }]} />;
}
