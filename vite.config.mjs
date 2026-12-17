import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import svgJar from "@svg-jar/plugin/vite";
import Icons from "unplugin-icons/vite";
import { scopedCSS } from "ember-scoped-css/vite";

export default defineConfig({
  /**
   * nvp.ui imports its icons as .svg files, and svg-jar turns them into components.
   */
  plugins: [ember(), svgJar({ target: "ember" }), Icons({ compiler: "ember" }), scopedCSS()],
  server: {
    proxy: {
      "/api": `http://localhost:${process.env.LOCAL_DJ_API_PORT ?? 4300}`,
    },
  },
});
