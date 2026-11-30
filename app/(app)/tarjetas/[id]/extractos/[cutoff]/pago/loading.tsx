import { ScreenSkeleton } from "@/components/screen-skeleton";

/** Registrar pago while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 4 }]} narrow />;
}
