import { ScreenSkeleton } from "@/components/screen-skeleton";

/** Movimiento while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "hero" }, { kind: "panel", rows: 5 }]} />;
}
