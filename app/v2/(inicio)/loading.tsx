import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Inicio while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "hero" }, { kind: "pair", rows: 3 }, { kind: "chart" }]} />;
}
