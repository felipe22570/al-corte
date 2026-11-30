"use client";

import type { CategoryRecord } from "@/lib/settings-types";
import { Button } from "../button";
import { useToast } from "../use-toast";
import { CategoryDialog } from "./category-dialog";

/** Categories as tags with their number of movements; each opens its dialog, and "Agregar" a new one (plan 53). */
export function CategoryTags({ categories, counts }: { categories: CategoryRecord[]; counts: Record<string, number> }) {
  const { toast, show } = useToast();
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="ajustes-categorias" className="m-0 text-heading">Categorías</h2>
      <CategoryDialog onSaved={show} trigger={<Button>Agregar</Button>} />
    </div>
    {categories.length === 0
      ? <p className="m-0 text-text-2">Sin categorías.</p>
      : <ul aria-labelledby="ajustes-categorias" className="m-0 flex list-none flex-wrap gap-2 p-0">
        {categories.map((category) => <li key={category.id}>
          <CategoryDialog category={category} onSaved={show} trigger={
            <button type="button" aria-label={`${category.name}, ${counts[category.id] ?? 0} ${counts[category.id] === 1 ? "movimiento" : "movimientos"}`}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-control border-0 bg-surface-raised px-3 text-body text-text pointer-coarse:min-h-11">
              {category.name}
              {counts[category.id] ? <span className="tabular-nums text-text-3">{counts[category.id]}</span> : null}
            </button>} />
        </li>)}
      </ul>}
    {toast}
  </>;
}
