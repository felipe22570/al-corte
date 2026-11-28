"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Segmented } from "../segmented";

const subscribe = () => () => {};
const options = [{ value: "system", label: "Sistema" }, { value: "light", label: "Claro" }, { value: "dark", label: "Oscuro" }];

/** Tema: system, light or dark, shared with the current interface through next-themes. */
export function ThemeControl() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return <Segmented label="Tema" options={options} value={mounted ? theme ?? "system" : "system"} onValueChange={setTheme} />;
}
