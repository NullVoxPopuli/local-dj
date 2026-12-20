<!-- ember.nvp:start -->

# local-dj

An Ember app, generated with [ember.nvp](https://github.com/NullVoxPopuli/ember.nvp).

## Check your work

After a change, run these scripts in this order:

1. `pnpm lint`
2. `pnpm test`
3. `pnpm build`

## Scripts

- `pnpm build`: `vite build`
- `pnpm dev`: `vite`
- `pnpm preview`: `vite preview`
- `pnpm start`: `vite`
- `pnpm lint:eslint`: `eslint . --cache`
- `pnpm lint:eslint:fix`: `eslint . --fix`
- `pnpm lint`: `concurrently "pnpm:lint:*(!fix)" --names "lint:" --prefixColors auto`
- `pnpm lint:fix`: `concurrently "pnpm:lint:*:fix" --names "fix:" --prefixColors auto && pnpm format`
- `pnpm format`: `prettier --write .`
- `pnpm lint:prettier`: `prettier --check .`
- `pnpm build:test`: `EMBER_ENV=test NODE_ENV=development vite build --mode development`
- `pnpm test:ci`: `testem ci --port 0`
- `pnpm test`: `pnpm build:test && pnpm test:ci`
- `pnpm lint:types`: `tsc --noEmit --runExternalCode`

## Modern Ember

This project uses Vite and template-tag components.
Code from older Ember versions does not work here.

- The `ember` CLI is not installed, so `ember generate` and `ember serve` fail. Use the scripts above.
- Write components in `.gjs` or `.gts` files, with `<template>`. Do not add `.hbs` files.
- Import `Component` from `@glimmer/component`, not from `@ember/component`.
- Use native classes, `@tracked`, and getters. Do not use `EmberObject`, `computed`, `get`, or `set`.
- Use `{{on}}` and `{{fn}}` in templates, not `{{action}}`.
- Import `trustHTML` from `@ember/template` to mark a string as safe HTML. Do not use `htmlSafe`.

## Project layout

- `app/app` registers the modules in `app/router`, the route folders in `app/routes/`, and `app/services/`.
  Everything else (components, helpers, modifiers, utils) is imported where it is used.
- Put a new component, helper, or modifier in the folder of the route that uses it, for example `app/routes/index/library.gts`.
  Move it to `app/components/` only when a second route imports it.
  If only one route uses a file in `app/components/`, move it into that route folder.
- Services from libraries are not registered automatically.
  Re-export each one in `app/services/`, for example `app/services/page-title.js`:

  ```js
  export { default } from "ember-page-title/services/page-title";
  ```

## Production build

`pnpm build`, then `pnpm preview`, serves the build on `$PORT`.
`vite preview` answers `index.html` for a URL with no file, so the router handles deep URLs.
This app needs no server of its own: to serve the build, for example from `start`, use `vite preview`.

`vite preview` does not build, and the code in the browser cannot read environment variables.
Vite writes them into the code when it builds:

- `VITE_` variables are on `import.meta.env`, for example `import.meta.env.VITE_API_URL`.
- For a variable without the prefix, add it with `define` in `vite.config.mjs`, then build again:

  ```js
  define: {
    "import.meta.env.API_URL": JSON.stringify(process.env.API_URL ?? ""),
  },
  ```

## Import aliases

From `imports` in `package.json`:

- `#app/*` → `./app/*`
- `#config` → `./app/config.ts`
- `#components/*` → `./app/components/*`
- `#services/*` → `./app/services/*`
- `#test-helpers/*` → `./tests/helpers/*`
- `#utils/*` → `./app/utils/*`

## Guides

- [Templates](https://raw.githubusercontent.com/ember-learn/guides-source/t3/port-glimmer-cheatsheet-reference/guides/release/reference/templates.md): syntax, keywords, and helpers.
  In `<template>`, these are keywords and need no import: `on`, `fn`, `eq`, `not`, `and`, `or`, and the other comparison helpers in the reference.
- [Application state](https://raw.githubusercontent.com/ember-learn/guides-source/nvp/lifetimes-of-state/guides/release/application-state/index.md): where each piece of state lives.
- [Reactivity](https://raw.githubusercontent.com/NullVoxPopuli/guides-source/nvp/reactivity/guides/release/in-depth-topics/reactivity/index.md): tracked state and derived state.

## Styling

### Scoped CSS (ember-scoped-css)

- Put the styles of a component in a `<style scoped>` block in its template, or in a `.css` file with the same name next to it.
- The build scopes each class to its component. `:global(.name)` keeps a class unscoped.
- In module code, `import { scopedClass } from "ember-scoped-css";` gives the scoped name of a class.

## Icons (unplugin-icons)

- Import an icon as a component from `~icons/<set>/<name>`, for example `import Check from "~icons/lucide/check";`, then `<Check />`.
- Each set is a package: `@iconify-json/<set>`. Install the set before you import from it. Find sets and names at https://icones.js.org/.
- Attributes on the component go on the rendered `<svg>`. Give a decorative icon `aria-hidden="true"`.

## Routes

- A route is a folder: `app/routes/<name>/`. A nested route is a nested folder: `app/routes/<parent>/<child>/`.
- In that folder, `+route` is the Route class, `+template` is the template, and `+controller` is the Controller.
  Make each one only when the route needs it.
- Files without a `+` in a route folder belong to that route alone. Import them with `./`.
  Only components that two or more routes use go in `app/components/`.
- `app/custom-layout` maps the folders to the names that the resolver looks up. There is no `app/templates/` or `app/controllers/`.
- Add each new route to `Router.map` in `app/router`.

## Tests (QUnit)

- Test files live in `tests/`. A file in `app/` whose name ends in `-test` runs too.
- `pnpm test` builds the tests, then runs them in headless Chrome.
- To run only the tests whose names contain some text, build once, then filter:

  ```sh
  pnpm build:test
  pnpm test:ci --test_page "tests/index.html?hidepassed&filter=<text>"
  ```

- Read state from the DOM with `assert.dom()` from qunit-dom.

## Types

- `pnpm lint:types` checks the types, templates included.
  Use it, not plain `tsc`: without `--runExternalCode`, `tsc` cannot read `.gts` and `.gjs` files.
- Imports of `.gts` and `.gjs` modules must include the extension.

<!-- ember.nvp:end -->
