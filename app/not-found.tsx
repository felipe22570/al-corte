import { ButtonLink } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { appRoutes } from "@/lib/routes";

/** A path outside every screen. Inside the app frame, `app/(app)/not-found.tsx` answers instead. */
export default function NotFound() {
  return <main className="flex min-h-dvh items-center justify-center p-6">
    <EmptyState title="No encontramos esta pantalla" action={<ButtonLink href={appRoutes.home}>Ir al inicio</ButtonLink>} className="w-full max-w-95" />
  </main>;
}
