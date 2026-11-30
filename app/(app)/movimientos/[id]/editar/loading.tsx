import { ScreenSkeleton } from "@/components/screen-skeleton";

/** Editar movimiento while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 6 }]} narrow />;
}
