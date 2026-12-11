import type { MetadataRoute } from "next";

/** Install as an app (PWA); the offline page is served by /sw.js when there is no network. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Narayana Hospital, Nellore",
    short_name: "Narayana",
    description: "24-hour multi-speciality care in Nellore",
    start_url: "/te",
    scope: "/",
    display: "standalone",
    background_color: "#F5F8FC",
    theme_color: "#023F75",
    lang: "te",
    icons: [{ src: "/logo.png", sizes: "380x123", type: "image/png" }],
  };
}
