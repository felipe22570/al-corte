import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "soft" | "secondary" | "danger" | "link" | "danger-link" | "icon" | "square" | "more";

const base = "inline-flex items-center justify-center gap-2 whitespace-nowrap no-underline cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";
const variants: Record<ButtonVariant, string> = {
  // Como máximo una por pantalla (D66).
  primary: "h-10 max-md:h-12 px-4.5 rounded-control bg-primary text-on-primary text-body font-semibold",
  soft: "h-10 max-md:h-12 px-4.5 rounded-control bg-primary-soft text-primary text-body font-semibold",
  secondary: "h-9 max-md:h-11 px-3.5 rounded-control border border-strong-border bg-transparent text-text text-support font-medium",
  danger: "h-9 max-md:h-11 px-3.5 rounded-control border border-danger bg-transparent text-danger text-support font-medium",
  link: "min-h-0 p-0 bg-transparent text-primary hover:text-primary-hover text-support underline underline-offset-2 pointer-coarse:min-h-11",
  "danger-link": "min-h-0 p-0 bg-transparent text-danger text-support underline underline-offset-2 pointer-coarse:min-h-11",
  icon: "size-9 max-md:size-11 rounded-control bg-surface-raised text-text-2",
  // Bordered squares: − and + of the stepper (40 px) and the "···" menu trigger (36 px).
  square: "size-10 max-md:size-11 shrink-0 rounded-control border border-strong-border bg-transparent text-text",
  more: "size-9 max-md:size-11 shrink-0 rounded-control border border-strong-border bg-transparent text-text",
};

export function buttonClasses(variant: ButtonVariant = "secondary", className?: string): string {
  return cx(base, variants[variant], className);
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant };

export function Button({ variant = "secondary", className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, "className"> & { variant?: ButtonVariant; className?: string; children: ReactNode };

/** A link that looks like a button; `data-button` keeps it out of the base link color. */
export function ButtonLink({ variant = "secondary", className, ...props }: ButtonLinkProps) {
  return <Link data-button="" className={buttonClasses(variant, className)} {...props} />;
}
