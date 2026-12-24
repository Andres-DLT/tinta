import Link from "next/link";
import type { ComponentProps } from "react";
import { readableTextColor } from "@/lib/color";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export const buttonStyles = {
  base: "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  primary: "bg-brand px-4 py-2 text-brand-fg shadow-xs hover:opacity-92",
  secondary:
    "border border-line bg-surface-elevated px-4 py-2 text-fg shadow-2xs hover:border-line-strong hover:bg-surface-2/60",
  ghost: "px-3 py-2 text-muted hover:bg-surface-2 hover:text-fg",
  danger: "border border-danger/25 bg-danger/10 px-4 py-2 text-danger hover:bg-danger/15",
};

type Variant = Exclude<keyof typeof buttonStyles, "base">;

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={cn(buttonStyles.base, buttonStyles[variant], className)} {...props} />;
}

export function Logo({ href = "/", subtitle }: { href?: string; subtitle?: string }) {
  return (
    <Link href={href} className="group flex items-center gap-2.5 text-fg">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-fg/10 bg-fg text-bg shadow-xs transition-transform group-hover:scale-[1.02]">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 3L6.5 14.2a5.5 5.5 0 0 0 11 0L12 3Z" strokeLinejoin="round" />
          <path d="M12 3v9.5" strokeLinecap="round" />
          <circle cx="12" cy="14" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-serif text-lg font-bold tracking-tight">Tinta</span>
        {subtitle && <span className="mt-0.5 text-[11px] font-normal text-muted">{subtitle}</span>}
      </span>
    </Link>
  );
}

export function initials(name: string) {
  const parts = name.match(/\p{L}+/gu) ?? name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}

export function Avatar({
  name,
  color,
  size = "md",
  className,
  title,
}: {
  name: string;
  color: string;
  size?: "xs" | "sm" | "md";
  className?: string;
  title?: string;
}) {
  const textColor = readableTextColor(color);
  return (
    <span
      title={title ?? name}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full font-semibold ring-2 ring-surface select-none",
        size === "xs"
          ? "size-5 text-[0.6rem]"
          : size === "sm"
            ? "size-7 text-[0.68rem]"
            : "size-9 text-xs",
        className,
      )}
      style={{ backgroundColor: color, color: textColor }}
    >
      {initials(name)}
    </span>
  );
}
