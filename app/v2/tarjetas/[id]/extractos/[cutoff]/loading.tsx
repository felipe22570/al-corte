import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Extracto while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "stats" }, { kind: "panel", rows: 6 }]} />;
}
