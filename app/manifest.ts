import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AgroGestor — gestão de fazenda",
    short_name: "AgroGestor",
    description:
      "Gestão de fazenda mista, offline-first, para o produtor brasileiro.",
    start_url: "/painel",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f6f1",
    theme_color: "#275232",
    lang: "pt-BR",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
