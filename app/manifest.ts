import type { MetadataRoute } from "next";

/** Panel telefonun ana ekranına uygulama gibi eklenebilsin. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Video Fabrikası",
    short_name: "Video Fabrikası",
    description: "Videolarını onayla, dört platformda yayınlansın.",
    start_url: "/",
    display: "standalone",
    lang: "tr",
    background_color: "#eff1f3",
    theme_color: "#14171d",
    icons: [
      { src: "/ikon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/ikon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/ikon-maske.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
