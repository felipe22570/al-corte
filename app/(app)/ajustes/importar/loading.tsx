import { ScreenSkeleton } from "@/components/screen-skeleton";

/** Importar while it loads (plan 54). */
export default function Loading() {
  return <ScreenSkeleton blocks={[{ kind: "upload" }]} />;
}
