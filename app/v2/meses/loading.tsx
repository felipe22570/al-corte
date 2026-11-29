import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Meses while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "chart" }, { kind: "panel", rows: 6 }]} />;
}
