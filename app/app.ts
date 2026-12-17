/**
 * Looking for services that come from addons?
 *
 * App-tree merging from libraries is not supported.
 * See: https://github.com/embroider-build/embroider/issues/2659
 *
 * For services, look in to either of:
 * - https://github.com/chancancode/ember-polaris-service-
 * - https://ember-primitives.pages.dev/6-utils/createService.md
 *   - https://ember-primitives.pages.dev/6-utils/createAsyncService.md
 */
import "@warp-drive/ember/install";

import Application from "@ember/application";
import setupInspector from "@embroider/legacy-inspector-support/ember-source-4.12";

import { customLayout } from "./custom-layout.ts";

export default class App extends Application {
  modules = {
    ...import.meta.glob("./router.*", { eager: true }),
    ...customLayout(
      import.meta.glob("./routes/**/+{route,template,controller}.{ts,gts}", { eager: true }),
    ),
    ...import.meta.glob("./services/**/*", { eager: true }),
  };
  inspector = setupInspector(this);
}
