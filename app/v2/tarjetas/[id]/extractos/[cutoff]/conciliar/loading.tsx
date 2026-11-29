import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Conciliar while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 5 }]} narrow />;
}
