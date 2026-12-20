import { defineConfig } from "vite";

/**
 * Bundles the Electron main process and the server into one file,
 * so the packaged app needs no node_modules.
 */
export default defineConfig({
  root: import.meta.dirname,
  build: {
    ssr: "main.ts",
    outDir: "../dist-desktop",
    emptyOutDir: true,
    target: "node24",
    rollupOptions: {
      /**
       * dbus-next loads x11 and usocket only when it needs them, and local-dj does not need them.
       */
      external: ["electron", "x11", "usocket"],
    },
  },
  ssr: {
    noExternal: true,
  },
});
