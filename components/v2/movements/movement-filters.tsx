"use client";

import Form from "next/form";
import { useRef, useState } from "react";
import type { HistoryCard, HistoryCategory } from "@/lib/history-types";
import { v2Routes } from "@/lib/routes";
import { Button } from "../button";
import { cx } from "../cx";
import { Input } from "../input";
import { Select } from "../select";
import { typeLabels } from "./movement-model";

/**
 * Filters of Movimientos in one row: text, card, category and type (F7). A select applies on change; the text on Enter.
 * The purchase month travels with the form and a new filter goes back to the first page. On a phone the selects open
 * from "Filtros", so the list starts higher.
 */
export function MovementFilters({ filters, cards, categories }: {
  filters: { mes: string; tarjeta?: string; categoria?: string; tipo?: string; q?: string }; cards: HistoryCard[]; categories: HistoryCategory[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const active = [filters.tarjeta, filters.categoria, filters.tipo].filter(Boolean).length;
  const [open, setOpen] = useState(active > 0);
  const submit = () => form.current?.requestSubmit();
  return <Form ref={form} action={v2Routes.movements()} replace scroll={false} aria-label="Filtros de movimientos"
    className="ui:grid ui:grid-cols-1 ui:gap-2.5 ui:md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
    <input type="hidden" name="mes" value={filters.mes} />
    <span className="ui:flex ui:gap-2.5">
      <Input type="search" name="q" aria-label="Buscar comercio o nota" placeholder="Buscar comercio o nota" defaultValue={filters.q ?? ""} maxLength={100} enterKeyHint="search" />
      <Button className="ui:md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{active ? `Filtros (${active})` : "Filtros"}</Button>
    </span>
    {[
      <Select key="tarjeta" name="tarjeta" aria-label="Tarjeta" defaultValue={filters.tarjeta ?? ""} onChange={submit}>
        <option value="">Todas las tarjetas</option>
        {cards.map((card) => <option key={card.id} value={card.id}>{card.name} ···· {card.last4}</option>)}
      </Select>,
      <Select key="categoria" name="categoria" aria-label="Categoría" defaultValue={filters.categoria ?? ""} onChange={submit}>
        <option value="">Todas las categorías</option>
        {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </Select>,
      <Select key="tipo" name="tipo" aria-label="Tipo" defaultValue={filters.tipo ?? ""} onChange={submit}>
        <option value="">Todos los tipos</option>
        {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select>,
    ].map((select) => <span key={select.key} className={cx(!open && "ui:max-md:hidden")}>{select}</span>)}
  </Form>;
}
