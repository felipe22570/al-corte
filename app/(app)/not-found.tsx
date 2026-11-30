import { EmptyState } from "@/components/empty-state";
import { ButtonLink } from "@/components/button";
import { appRoutes } from "@/lib/routes";

export default function AppNotFound() {
  return <EmptyState title="No encontramos esta pantalla" action={<ButtonLink href={appRoutes.home} variant="secondary">Ir al inicio</ButtonLink>} />;
}
