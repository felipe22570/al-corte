"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { appRoutes } from "@/lib/routes";
import { cx } from "./cx";
import { Menu, MenuLink } from "./menu";
import { activeNavKey, type NavKey } from "./nav-items";

const tab = "flex min-h-11 flex-1 items-center justify-center text-tag no-underline";

/** Phone navigation: Inicio, Tarjetas, the new-expense button, Movimientos and "Más" with the other destinations. */
export function BottomNav({ draftCount }: { draftCount: number }) {
  const active = activeNavKey(usePathname());
  const link = (key: NavKey, href: string, label: string) => <Link href={href} data-button="" aria-current={active === key ? "page" : undefined}
    className={cx(tab, active === key ? "font-semibold text-text" : "font-medium text-text-3")}>{label}</Link>;
  const inMore = active === "drafts" || active === "subscriptions" || active === "settings";
  return <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-1 border-t border-line bg-ground px-2.5 pt-2 pb-[max(1.375rem,env(safe-area-inset-bottom))] md:hidden">
    {link("home", appRoutes.home, "Inicio")}
    {link("cards", appRoutes.cards, "Tarjetas")}
    <Link href={appRoutes.newMovement()} data-button="" aria-label="Nuevo gasto" className="flex size-13 shrink-0 items-center justify-center rounded-panel bg-primary text-on-primary no-underline"><Plus aria-hidden="true" className="size-6.5" strokeWidth={2} /></Link>
    {link("movements", appRoutes.movements(), "Movimientos")}
    <Menu side="top" triggerContent="Más" trigger={<button type="button" aria-current={inMore ? "page" : undefined} className={cx(tab, "cursor-pointer bg-transparent", inMore ? "font-semibold text-text" : "font-medium text-text-3")} />}>
      <MenuLink href={appRoutes.drafts} badge={draftCount > 0 ? <span className="rounded-full bg-track px-2 py-px text-tag font-semibold">{draftCount}</span> : undefined}>Por confirmar</MenuLink>
      <MenuLink href={appRoutes.subscriptions}>Suscripciones</MenuLink>
      <MenuLink href={appRoutes.settings}>Ajustes</MenuLink>
    </Menu>
  </nav>;
}
