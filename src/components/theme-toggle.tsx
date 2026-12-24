"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "./ui";

export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "tinta-theme";
const EVENT_NAME = "tinta-theme-change";

function readStoredTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // localStorage no disponible
  }
  return "system";
}

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener(EVENT_NAME, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(EVENT_NAME, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function applyThemeAttribute(pref: ThemePreference) {
  const root = document.documentElement;
  if (pref === "light" || pref === "dark") {
    root.dataset.theme = pref;
  } else {
    delete root.dataset.theme;
  }
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore<ThemePreference>(
    subscribeTheme,
    readStoredTheme,
    () => "system",
  );

  const select = (next: ThemePreference) => {
    applyThemeAttribute(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignorar si storage está bloqueado
    }
    window.dispatchEvent(new Event(EVENT_NAME));
  };

  if (compact) {
    const nextOrder: Record<ThemePreference, ThemePreference> = {
      system: "light",
      light: "dark",
      dark: "system",
    };
    const labelMap: Record<ThemePreference, string> = {
      system: "Tema automático (clic para claro)",
      light: "Tema claro (clic para oscuro)",
      dark: "Tema oscuro (clic para automático)",
    };
    const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

    return (
      <button
        type="button"
        onClick={() => select(nextOrder[theme])}
        title={labelMap[theme]}
        aria-label={labelMap[theme]}
        className="no-print grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
      >
        <Icon className="size-4" aria-hidden />
      </button>
    );
  }

  const items: Array<{ id: ThemePreference; label: string; icon: typeof Sun }> = [
    { id: "light", label: "Claro", icon: Sun },
    { id: "dark", label: "Oscuro", icon: Moon },
    { id: "system", label: "Auto", icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label="Tema visual"
      className="no-print inline-flex items-center rounded-lg border border-line bg-surface-2 p-0.5 text-xs"
    >
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => select(id)}
          aria-pressed={theme === id}
          title={`Tema ${label.toLowerCase()}`}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors cursor-pointer",
            theme === id ? "bg-surface-elevated text-fg shadow-xs" : "text-muted hover:text-fg",
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}
