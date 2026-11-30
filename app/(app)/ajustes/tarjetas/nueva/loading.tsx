import { ScreenSkeleton } from "@/components/screen-skeleton";

/** Nueva tarjeta while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 4 }, { kind: "form", fields: 3 }]} narrow />;
}
