import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";

const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base,
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      workbox: {
        // Precache ainult rakenduse kest. Varem olid siin ka webp/hdr/glb, mis
        // tähendas ~37 MB allalaadimist juba esimesel külastusel — paralleelselt
        // mängu enda kriitiliste päringutega. Suured varad käivad nüüd
        // runtimeCaching'u kaudu: nad jõuavad vahemällu siis, kui neid päriselt
        // kasutatakse, ja offline-tugi säilib.
        globPatterns: ["**/*.{js,css,html,ico,svg,webmanifest,txt}", "icons/*.png"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Vaikimisi serveerib Workbox index.html alati precache'ist ja avastab
        // uue versiooni alles pärast vana rakenduse käivitumist. Navigatsioon
        // küsib nüüd esmalt võrku; offline'is langeb ühe sekundi järel tagasi
        // viimase runtime-vastuse või precache'i index.html peale.
        navigateFallback: undefined,
        // Muidu teisendab precache'i marsruut `/` vaikimisi `/index.html`-ks
        // ja jõuab network-first reeglist ette.
        directoryIndex: null,
        runtimeCaching: [
          {
            // Tekstuurid, mudelid ja HDRI-d: sisu on failinime taga muutumatu,
            // seega CacheFirst. Vahemällu jõuavad ainult tegelikult kasutatud
            // varad (nt ainult valitud raja propid).
            urlPattern: ({ url }) =>
              /\/(textures|models|env|brand)\/.*\.(webp|png|jpe?g|glb|hdr|svg)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "boatrace-assets",
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 60 },
            },
          },
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: {
              cacheName: "boatrace-pages",
              networkTimeoutSeconds: 1,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 8 },
              precacheFallback: { fallbackURL: "index.html" },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("../shared/src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      [`${base.replace(/\/$/, "")}/ws`]: { target: "ws://localhost:8090", ws: true },
    },
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // three eraldi tükiks: mängukoodi muutus ei tühista enam kasutaja
        // vahemälust kogu bundle'it, vaid ainult rakenduse osa.
        manualChunks(id) {
          if (id.includes("node_modules/three/")) return "three";
        },
      },
    },
  },
});
