import { ScreenSkeleton } from "@/components/v2/screen-skeleton";

/** Editar tarjeta while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "form", fields: 4 }, { kind: "form", fields: 3 }]} narrow />;
}
