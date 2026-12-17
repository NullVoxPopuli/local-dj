import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import Icons from "unplugin-icons/vite";
import { scopedCSS } from "ember-scoped-css/vite";

export default defineConfig({
  plugins: [ember(), Icons({ compiler: "ember" }), scopedCSS()],
});
