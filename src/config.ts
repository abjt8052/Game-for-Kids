/**
 * Build-time configuration.
 *
 * `EXPO_PUBLIC_*` variables are inlined into the JavaScript bundle, so nothing
 * secret may live here. The app never holds an LLM API key: it talks to the
 * content server in `server/`, and that server holds the key. See README.md.
 *
 * Each variable is read as a **static** `process.env.NAME` expression. That is
 * not a style choice: Expo's bundler substitutes the value by matching that
 * exact syntax, so a dynamic lookup like `process.env[name]` compiles to a
 * runtime read of an object that does not exist on a device - and every setting
 * silently falls back to its default.
 */

function tidy(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * URL of the content server. Empty by default - out of the box the app plays
 * entirely offline, which is the Version-0 baseline.
 */
export const CONTENT_API_URL = tidy(process.env.EXPO_PUBLIC_CONTENT_API_URL);

/** How long to wait for the content server before falling back. */
export const CONTENT_TIMEOUT_MS = (() => {
  const parsed = Number(tidy(process.env.EXPO_PUBLIC_CONTENT_TIMEOUT_MS));
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 12000;
})();

/**
 * Where "Update content" posts. Optional: when it is empty the engine derives
 * it from `CONTENT_API_URL` (`.../content` has a sibling `.../update`), so the
 * usual setup needs one variable, not two.
 */
export const CONTENT_UPDATE_URL = tidy(process.env.EXPO_PUBLIC_CONTENT_UPDATE_URL);

/** How long to wait for a content update. Generating a batch takes a while. */
export const CONTENT_UPDATE_TIMEOUT_MS = (() => {
  const parsed = Number(tidy(process.env.EXPO_PUBLIC_CONTENT_UPDATE_TIMEOUT_MS));
  return Number.isFinite(parsed) && parsed >= 5000 ? parsed : 90000;
})();

export const CONTENT_ENGINE_ENABLED = CONTENT_API_URL.length > 0;
