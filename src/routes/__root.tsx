import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function RoadDecoration() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute left-1/2 top-1/2 h-[44rem] w-48 -translate-x-1/2 -translate-y-1/2 rotate-[24deg] rounded-[45%] border-x border-white/20 bg-gradient-to-r from-white/[0.035] via-white/[0.075] to-white/[0.035] shadow-[0_0_100px_oklch(0.76_0.19_150_/_0.08)]" />
      <div className="absolute left-1/2 top-1/2 h-[42rem] w-40 -translate-x-1/2 -translate-y-1/2 rotate-[24deg] border-x border-white/15" />
      <div className="absolute left-1/2 top-1/2 h-[42rem] -translate-x-1/2 -translate-y-1/2 rotate-[24deg] animate-pulse border-l-2 border-dashed border-white/25" />
      <div className="absolute left-[calc(50%+0.75rem)] top-1/2 h-[42rem] -translate-y-1/2 rotate-[24deg] border-l border-dashed border-white/15" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,var(--background)_78%)]" />
    </div>
  );
}

function NotFoundComponent() {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Página no encontrada · AUTOESCUELA 3D";
    titleRef.current?.focus();
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <RoadDecoration />
      <div className="relative z-10 max-w-md text-center" aria-labelledby="not-found-title">
        <h1 ref={titleRef} tabIndex={-1} className="text-7xl font-bold text-foreground">
          404
        </h1>
        <h2 id="not-found-title" className="mt-4 text-xl font-semibold text-foreground">
          Página no encontrada
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          La página que buscas no existe o se ha trasladado.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            Ir al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Error al cargar la página · AUTOESCUELA 3D";
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    titleRef.current?.focus();
    return () => {
      document.title = previousTitle;
    };
  }, [error]);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <RoadDecoration />
      <section className="relative z-10 max-w-md text-center" role="alert" aria-labelledby="error-title" aria-describedby="error-description">
        <h1
          ref={titleRef}
          id="error-title"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          No se ha podido cargar la página
        </h1>
        <p id="error-description" className="mt-2 text-sm text-muted-foreground">
          Ha ocurrido un error. Puedes intentarlo de nuevo o volver al inicio.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await router.invalidate();
              reset();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            Intentar de nuevo
          </button>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            Ir al inicio
          </Link>
        </div>
      </section>
    </main>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#101827" },
      { title: "AUTOESCUELA 3D" },
      { name: "description", content: "Simulador 3D del examen práctico de conducir." },
      { property: "og:title", content: "AUTOESCUELA 3D" },
      { property: "og:description", content: "Simulador 3D del examen práctico de conducir." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Barlow:wght@400;500;600&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
