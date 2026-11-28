"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactElement } from "react";
import { archiveCategory, createCategory, updateCategory } from "@/lib/actions/categories";
import { CATEGORY_ICON_NAMES, categoryIconLabels } from "@/lib/category-icons";
import type { CategoryRecord } from "@/lib/settings-types";
import { Button } from "../button";
import { Dialog, DialogClose } from "../dialog";
import { describedBy, Field } from "../field";
import { Input } from "../input";
import { Select } from "../select";

/**
 * Categoría in a dialog (plan 53, D61): name, its icon in "Más opciones" (the new interface does not show icons, but the
 * current one does) and "Archivar", which asks first because an archived category does not come back (D66).
 */
export function CategoryDialog({ category, trigger, onSaved }: { category?: CategoryRecord; trigger: ReactElement; onSaved: (message: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(category?.icon ?? "ellipsis");
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = category ? `category-${category.id}` : "category-new";

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, message: string) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (!result.ok) { setError(result.error ?? "No pudimos guardar la categoría."); return; }
      setOpen(false);
      onSaved(message);
      router.refresh();
    } catch {
      setError("No pudimos guardar la categoría. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError("Ingresa un nombre."); return; }
    void run(() => category ? updateCategory(category.id, { name, icon }) : createCategory({ name, icon }), "Categoría guardada");
  };
  const onOpenChange = (next: boolean) => {
    if (next) { setName(category?.name ?? ""); setIcon(category?.icon ?? "ellipsis"); setArchiving(false); setError(""); }
    setOpen(next);
  };

  if (archiving && category) {
    return <Dialog title={`¿Archivar ${category.name}?`} trigger={trigger} open={open} onOpenChange={onOpenChange}
      footer={<><Button variant="danger" disabled={busy} onClick={() => void run(() => archiveCategory(category.id), "Categoría archivada")}>{busy ? "Guardando…" : "Archivar categoría"}</Button><Button variant="link" onClick={() => setArchiving(false)}>Volver</Button></>}>
      <p className="ui:m-0 ui:text-text-2">No se puede deshacer. Sus movimientos la conservan.</p>
      {error && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </Dialog>;
  }
  return <Dialog title={category ? "Categoría" : "Nueva categoría"} trigger={trigger} open={open} onOpenChange={onOpenChange}
    footer={<>
      <Button type="submit" form={`${id}-form`} variant="primary" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
      <DialogClose>Cancelar</DialogClose>
      {category && <Button variant="danger-link" className="ui:ml-auto" onClick={() => { setError(""); setArchiving(true); }}>Archivar</Button>}
    </>}>
    <form id={`${id}-form`} noValidate onSubmit={save} className="ui:flex ui:flex-col ui:gap-4">
      <Field id={`${id}-name`} label="Nombre" error={error && !name.trim() ? error : undefined}>
        <Input id={`${id}-name`} autoComplete="off" placeholder="Mercado" maxLength={60} value={name} onChange={(event) => setName(event.target.value)}
          aria-invalid={error && !name.trim() ? true : undefined} aria-describedby={describedBy(`${id}-name`, undefined, error && !name.trim() ? error : undefined)} />
      </Field>
      <details className="ui:group">
        <summary className="ui:flex ui:min-h-11 ui:w-fit ui:cursor-pointer ui:list-none ui:items-center ui:gap-1.5 ui:text-support ui:font-semibold ui:text-primary ui:[&::-webkit-details-marker]:hidden">
          <ChevronDown aria-hidden="true" className="ui:size-4 ui:-rotate-90 ui:transition-transform ui:group-open:rotate-0" strokeWidth={1.75} />Más opciones
        </summary>
        <Field id={`${id}-icon`} label="Icono" className="ui:pt-2">
          <Select id={`${id}-icon`} value={icon} onChange={(event) => setIcon(event.target.value)}>
            {CATEGORY_ICON_NAMES.map((value) => <option key={value} value={value}>{categoryIconLabels[value]}</option>)}
          </Select>
        </Field>
      </details>
      {error && name.trim() && <span role="alert" className="ui:text-support ui:text-danger">{error}</span>}
    </form>
  </Dialog>;
}
