import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Iniciar sesión",
  description: "Accede a tus documentos y paneles compartidos en Tinta.",
};

export default function LoginPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-6">
        <Logo />
        <ThemeToggle compact />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <h1 className="font-serif text-3xl font-bold tracking-tight">Bienvenido a Tinta</h1>
            <p className="mt-1.5 text-sm text-muted">
              Accede a tus documentos y paneles compartidos en tiempo real.
            </p>
          </div>

          {/* useSearchParams() necesita un límite de Suspense */}
          <Suspense
            fallback={
              <div className="h-[23rem] animate-pulse rounded-2xl border border-line bg-surface-elevated" />
            }
          >
            <LoginForm />
          </Suspense>

          <p className="mt-5 text-center text-xs text-muted">
            ¿Solo quieres explorar la experiencia?{" "}
            <Link href="/demo" className="font-medium text-brand underline underline-offset-3">
              Prueba la sala interactiva sin crear cuenta
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
