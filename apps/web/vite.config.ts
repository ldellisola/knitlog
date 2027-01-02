import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** iPhone screens, upright: width, height and pixels per point. Pictures come from launch-images.mjs. */
const iphones = [
  [375, 667, 2],
  [414, 896, 2],
  [414, 736, 3],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
] as const;

const headTags: Plugin = {
  name: "knitlog-head-tags",
  transformIndexHtml: () => [
    // Before the default theme colour, because the first match wins.
    { tag: "meta", injectTo: "head-prepend", attrs: { name: "theme-color", media: "(prefers-color-scheme: dark)", content: "#0f1526" } },
    { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: "/icon.svg" } },
    { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
    ...iphones.map(([width, height, scale]) => ({
      tag: "link",
      attrs: {
        rel: "apple-touch-startup-image",
        media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: portrait)`,
        href: `/icon-launch-${width * scale}x${height * scale}.png`,
      },
    })),
  ],
};

export default defineConfig({
  plugins: [
    react(),
    headTags,
    VitePWA({
      // The app asks before it reloads, see ui/UpdateBanner.tsx.
      registerType: "prompt",
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png}", "**/*-latin-*.woff2"],
        globIgnores: ["icon-launch-*"], // only the phone itself uses these
        navigateFallback: "/index.html",
        // /sign-in goes to the server, so that the reverse proxy can show its login page.
        navigateFallbackDenylist: [/^\/api\//, /^\/sign-in/],
      },
      manifest: {
        id: "/",
        name: "Knitlog",
        short_name: "Knitlog",
        description: "Knitting patterns, followed row by row",
        lang: "en",
        start_url: "/",
        display: "standalone",
        background_color: "#1f2a44",
        theme_color: "#1f2a44",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  // The server's Content-Security-Policy does not allow fonts inside the CSS.
  build: { assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: { environment: "jsdom", include: ["{src,test}/**/*.test.{ts,tsx}"] },
});
