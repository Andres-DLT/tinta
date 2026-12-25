import Link from "next/link";
import { buttonStyles, cn } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-20">
      <div className="paper-card max-w-md rounded-2xl border border-line bg-surface-elevated p-8 text-center">
        <p className="font-mono text-xs font-semibold tracking-widest text-accent-warm uppercase">
          Error 404
        </p>
        <h1 className="mt-2 font-serif text-2xl font-bold">Página no encontrada</h1>
        <p className="mt-2 text-sm text-muted">
          El enlace no es válido o el archivo solicitado ya no existe.
        </p>
        <Link href="/docs" className={cn(buttonStyles.base, buttonStyles.primary, "mt-6")}>
          Ir a mi espacio
        </Link>
      </div>
    </main>
  );
}
