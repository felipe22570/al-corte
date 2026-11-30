"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Toast } from "./toast";

/** A confirmation shown for a few seconds after an action on the same screen ("Suscripción guardada"). */
export function useToast(duration = 4000): { toast: ReactNode; show: (text: string) => void } {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), duration);
    return () => clearTimeout(timer);
  }, [message, duration]);
  return {
    toast: message ? <Toast key={message.key} floating>{message.text}</Toast> : null,
    show: (text) => setMessage({ text, key: Date.now() }),
  };
}
