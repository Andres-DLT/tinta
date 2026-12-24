import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { HomeShowcase } from "@/components/home-showcase";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo, buttonStyles, cn } from "@/components/ui";

const pillars = [
  {
    number: "01",
    title: "Documentos y paneles en un mismo lugar",
    text: "Redacta minutas, propuestas o políticas con formato editorial, o abre un panel compartido con indicadores, etapas, responsables y votaciones en vivo.",
  },
  {
    number: "02",
    title: "Colaboración simultánea sin conflictos",
    text: "Cada cambio viaja al instante mediante estructuras CRDT (Yjs). Dos o diez personas pueden editar la misma línea o actualizar el mismo indicador sin pisarse.",
  },
  {
    number: "03",
    title: "Control corporativo de accesos",
    text: "Asigna permisos de propietario, editor o lector. Invita por correo incluso antes de que la persona cree su cuenta o comparte enlaces controlados.",
  },
  {
    number: "04",
    title: "Continuidad con o sin conexión",
    text: "Respaldo local automático en el navegador ante cortes de red, exportación directa a Markdown e impresión limpia en PDF con formato ejecutivo.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line/80 bg-surface/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-6">
          <Logo subtitle="Espacio colaborativo" />
          <nav className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/demo"
              className={cn(buttonStyles.base, buttonStyles.ghost, "hidden sm:inline-flex")}
            >
              Demostración
            </Link>
            <Link href="/login" className={cn(buttonStyles.base, buttonStyles.ghost)}>
              Iniciar sesión
            </Link>
            <Link href="/docs" className={cn(buttonStyles.base, buttonStyles.primary)}>
              Abrir espacio
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-6 sm:py-16">
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <section>
            <p className="text-xs font-semibold tracking-widest text-brand uppercase">
              Redacción y coordinación en tiempo real
            </p>
            <h1 className="mt-3 font-serif text-4xl leading-[1.12] font-bold tracking-tight text-balance sm:text-5xl">
              Donde tu equipo redacta acuerdos y da seguimiento al trabajo en vivo.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg text-pretty">
              Tinta combina documentos claros con paneles compartidos de objetivos, actividades y
              decisiones. Pensado para dirección, finanzas, operaciones, comercial, personas e
              ingeniería, sin curva de aprendizaje.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login?mode=signup"
                id="cta-signup"
                className={cn(buttonStyles.base, buttonStyles.primary, "px-5 py-2.5")}
              >
                Crear cuenta gratis
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/demo"
                id="cta-live-demo"
                className={cn(buttonStyles.base, buttonStyles.secondary, "px-5 py-2.5")}
              >
                <Play className="size-3.5 text-accent-warm" aria-hidden />
                Probar en vivo sin cuenta
              </Link>
            </div>

            <p className="mt-4 text-xs text-muted">
              Plantillas listas para comités semanales, seguimiento de proyectos, operación de área
              y minutas ejecutivas.
            </p>
          </section>

          <HomeShowcase />
        </div>

        <section
          aria-label="Capacidades principales"
          className="mt-16 border-t border-line pt-12 sm:mt-20"
        >
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {pillars.map((item) => (
              <article key={item.number} className="space-y-2">
                <span className="font-mono text-xs font-semibold text-accent-warm">
                  {item.number}
                </span>
                <h2 className="text-base font-semibold tracking-tight">{item.title}</h2>
                <p className="text-sm leading-relaxed text-muted">{item.text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-6 text-xs text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 sm:px-6">
          <span>Tinta · Documentos y paneles colaborativos en tiempo real</span>
          <div className="flex items-center gap-4">
            <Link href="/demo" className="hover:text-fg hover:underline">
              Sala de demostración
            </Link>
            <Link href="/docs" className="hover:text-fg hover:underline">
              Mis archivos
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
