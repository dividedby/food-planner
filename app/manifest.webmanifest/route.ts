// The web app manifest. A route handler, not Next's `app/manifest.ts`, because
// that writes its own link tag, which can't send cookies (see app/layout.tsx).
import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export function GET() {
  const manifest: MetadataRoute.Manifest = {
    name: "Picnic",
    short_name: "Picnic",
    description:
      "A household dinner planner: recipes, the kitchen and the week's dinners.",
    start_url: "/",
    display: "standalone",
    // The light Page and Sky colors. A manifest can't follow the theme.
    background_color: "#ffffff",
    theme_color: "#bfd3ff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
