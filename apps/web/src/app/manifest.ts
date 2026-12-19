import type { MetadataRoute } from "next";

// Lets phones add Khelghar to the home screen with its own icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Khelghar",
    short_name: "Khelghar",
    description: "Mini games from Nepal to play in your browser.",
    start_url: "/",
    display: "standalone",
    background_color: "#17110c",
    theme_color: "#17110c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
