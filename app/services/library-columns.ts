import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

const KEY = "local-dj/hidden-columns";

/**
 * Most songs have no comment, so the column starts hidden.
 */
const DEFAULT_HIDDEN = ["comment"];

/**
 * Storage can be blocked, for example in a private window. The defaults then apply.
 */
function stored() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");

    return Array.isArray(value) ? value.filter((key) => typeof key === "string") : DEFAULT_HIDDEN;
  } catch {
    return DEFAULT_HIDDEN;
  }
}

/**
 * The columns of the Preview list that the DJ hides. Each browser keeps its own.
 */
export default class LibraryColumnsService extends Service {
  @tracked hidden: string[] = stored();

  isShown = (key: string) => !this.hidden.includes(key);

  setShown = (key: string, shown: boolean) => {
    const others = this.hidden.filter((hidden) => hidden !== key);

    this.hidden = shown ? others : others.concat(key);

    try {
      localStorage.setItem(KEY, JSON.stringify(this.hidden));
    } catch {
      /* The choice stays for this visit. */
    }
  };
}

declare module "@ember/service" {
  interface Registry {
    "library-columns": LibraryColumnsService;
  }
}
