import type { TOC } from "@ember/component/template-only";

const ApplicationError: TOC<{ Args: { model: Error } }> = <template>
  <main class="error">
    <h1>local-dj cannot start</h1>
    <p>{{@model.message}}</p>
    <p>Make sure that the local-dj server runs. In the project folder, run
      <code>pnpm start</code>.</p>
  </main>

  <style scoped>
    .error {
      max-inline-size: 40rem;
      margin: 4rem auto;
      padding: var(--padding-4);
    }
  </style>
</template>;

export default ApplicationError;
