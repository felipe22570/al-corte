"use client";

import { useState } from "react";
import { EXPORT_TABLES, type ExportTable } from "@/lib/export-schema";
import { appRoutes } from "@/lib/routes";
import { buttonClasses } from "../button";
import { Select } from "../select";

const tables = Object.entries(EXPORT_TABLES) as Array<[ExportTable, { label: string }]>;

/** Respaldo: the full JSON and one CSV per table of `lib/export-schema.ts`, from the shared export route. */
export function BackupLinks() {
  const [table, setTable] = useState<ExportTable>("transactions");
  return <>
    <a href={appRoutes.exportData({ formato: "json" })} className={buttonClasses("link")}>JSON completo</a>
    <Select aria-label="Tabla del CSV" value={table} onChange={(event) => setTable(event.target.value as ExportTable)}>
      {tables.map(([key, config]) => <option key={key} value={key}>{config.label}</option>)}
    </Select>
    <a href={appRoutes.exportData({ formato: "csv", tabla: table })} className={buttonClasses("link")}>CSV<span className="sr-only"> de {EXPORT_TABLES[table].label}</span></a>
  </>;
}
