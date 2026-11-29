import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Registrar pago while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 4 }]} narrow />;
}
