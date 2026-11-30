"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Toast } from "./toast";

/** A confirmation after leaving a form ("Gasto guardado", "Movimiento confirmado"): shown for a few seconds, then the address drops its query. */
export function SavedToast({ text }: { text: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setShown(false);
      router.replace(pathname, { scroll: false });
    }, 4000);
    return () => clearTimeout(timer);
  }, [router, pathname]);
  return shown ? <Toast floating>{text}</Toast> : null;
}
