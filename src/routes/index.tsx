import { createFileRoute } from "@tanstack/react-router";
import { App } from "@/game/ui/App";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "AUTOESCUELA 3D — Examen práctico de conducir" },
      { name: "description", content: "Simulador 3D del examen práctico de conducir del permiso B de la DGT: conduce por la ciudad, sigue al examinador y obtén tu APTO." },
      { property: "og:title", content: "AUTOESCUELA 3D — Examen práctico de conducir" },
      { property: "og:description", content: "Conduce por una ciudad 3D, respeta semáforos, STOP y rotondas, y descubre si eres APTO." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: App,
});
