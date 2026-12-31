import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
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
}
