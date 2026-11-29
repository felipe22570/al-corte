"use client";

import type { CategoryRecord } from "@/lib/settings-types";
import { Button } from "../button";
import { useToast } from "../use-toast";
import { CategoryDialog } from "./category-dialog";

/** Categories as tags with their number of movements; each opens its dialog, and "Agregar" a new one (plan 53). */
export function CategoryTags({ categories, counts }: { categories: CategoryRecord[]; counts: Record<string, number> }) {
  const { toast, show } = useToast();
  return <>
    <div className="ui:flex ui:flex-wrap ui:items-center ui:justify-between ui:gap-2">
      <h2 id="ajustes-categorias" className="ui:m-0 ui:text-heading">Categorías</h2>
      <CategoryDialog onSaved={show} trigger={<Button>Agregar</Button>} />
    </div>
    {categories.length === 0
      ? <p className="ui:m-0 ui:text-text-2">Sin categorías.</p>
      : <ul aria-labelledby="ajustes-categorias" className="ui:m-0 ui:flex ui:list-none ui:flex-wrap ui:gap-2 ui:p-0">
        {categories.map((category) => <li key={category.id}>
          <CategoryDialog category={category} onSaved={show} trigger={
            <button type="button" aria-label={`${category.name}, ${counts[category.id] ?? 0} ${counts[category.id] === 1 ? "movimiento" : "movimientos"}`}
              className="ui:inline-flex ui:min-h-9 ui:cursor-pointer ui:items-center ui:gap-2 ui:rounded-control ui:border-0 ui:bg-surface-raised ui:px-3 ui:text-body ui:text-text ui:pointer-coarse:min-h-11">
              {category.name}
              {counts[category.id] ? <span className="ui:tabular-nums ui:text-text-3">{counts[category.id]}</span> : null}
            </button>} />
        </li>)}
      </ul>}
    {toast}
  </>;
}
