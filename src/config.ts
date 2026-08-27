/**
 * Build-time configuration.
 *
 * `EXPO_PUBLIC_*` variables are inlined into the JavaScript bundle, so nothing
 * secret may live here. The app never holds an LLM API key: it talks to the
 * content server in `server/`, and that server holds the key. See README.md.
 */

function readEnv(name: string): string {
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * URL of the content server. Empty by default - out of the box the app plays
 * entirely offline, which is the Version-0 baseline.
 */
export const CONTENT_API_URL = readEnv('EXPO_PUBLIC_CONTENT_API_URL');

/** How long to wait for the content server before falling back. */
export const CONTENT_TIMEOUT_MS = (() => {
  const parsed = Number(readEnv('EXPO_PUBLIC_CONTENT_TIMEOUT_MS'));
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 8000;
})();

export const CONTENT_ENGINE_ENABLED = CONTENT_API_URL.length > 0;
