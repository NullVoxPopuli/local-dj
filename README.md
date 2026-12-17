# local-dj

An Ember application created with `ember.nvp`.

## Getting Started

### Prerequisites

- Node.js >= 24
- pnpm

### Installation

```sh
pnpm install
```

### Development

To start the local development server:

```sh
pnpm dev
```

### Production build

To build the app, then serve the build on `$PORT` (default 4200):

```sh
pnpm build
pnpm preview
```

## Features & Tooling

### Styling

#### Scoped CSS

[ember-scoped-css](https://github.com/auditboard/ember-scoped-css) scopes the CSS of each component to that component.
Put the CSS in a `<style scoped>` block in the template, or in a `.css` file next to the component.

### GitHub Actions

Continuous Integration (CI) is configured under `.github/workflows/ci.yml` for automated testing and linting.

### Icons

[unplugin-icons](https://github.com/unplugin/unplugin-icons) gives each icon of an [Iconify icon set](https://icones.js.org/) as a component.
Add a set to the dev dependencies before you import from it, for example `@iconify-json/lucide`.

```gjs
import Check from "~icons/lucide/check";

<template><Check class="icon" aria-hidden="true" /></template>
```

### Routes

Each route has a folder in `app/routes/`, for example `app/routes/about/`:

- `+route`: the Route class, when the route loads data.
- `+template`: the template.
- `+controller`: the Controller, only for query params.

Components, helpers, and other files that only one route uses go in the same folder.

### Prettier

Code formatting is managed with [Prettier](https://prettier.io/).

- `pnpm format` - Format code
- `pnpm lint:prettier` - Check code formatting

### TypeScript

This project uses TypeScript 7 and [ember-content-mapper](https://github.com/NullVoxPopuli/ember-content-mapper) for static type checking.

- `pnpm lint:types` - Typecheck code with TypeScript
- Imports of `.gts` and `.gjs` modules must include the extension
- Editor setup: see [ember-content-mapper's editors section](https://github.com/NullVoxPopuli/ember-content-mapper#editors)
