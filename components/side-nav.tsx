"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/brand";
import { appRoutes } from "@/lib/routes";
import { ButtonLink } from "./button";
import { cx } from "./cx";
import { activeNavKey, navItems } from "./nav-items";

/** Desktop navigation (216–248 px): name, "Nuevo gasto" and the six destinations, with the drafts counter. */
export function SideNav({ draftCount }: { draftCount: number }) {
  const active = activeNavKey(usePathname());
  return <nav aria-label="Principal" className="sticky top-0 hidden h-dvh w-58 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line px-4 py-6 md:flex">
    <Link href={appRoutes.home} data-button="" className="px-2 font-display text-wordmark text-text no-underline">{APP_NAME}</Link>
    <ButtonLink href={appRoutes.newMovement()} variant="soft" className="w-full"><Plus aria-hidden="true" className="size-5" strokeWidth={1.75} />Nuevo gasto</ButtonLink>
    <div className="flex flex-col gap-0.5">
      {navItems().map((item) => {
        const current = item.key === active;
        return <Link key={item.key} href={item.href} data-button="" aria-current={current ? "page" : undefined}
          className={cx("flex h-9 items-center justify-between gap-2 rounded-item px-2.5 no-underline", current ? "bg-surface font-semibold text-text dark:bg-surface-raised" : "text-text-2 hover:text-text")}>
          {item.label}
          {item.key === "drafts" && draftCount > 0 && <span className="rounded-full bg-track px-2 py-px text-tag font-semibold text-text" aria-label={`${draftCount} por confirmar`}>{draftCount}</span>}
        </Link>;
      })}
    </div>
  </nav>;
}
