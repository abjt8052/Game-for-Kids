/**
 * Folds an Expo web export into one self-contained HTML file.
 *
 *   npx expo export --platform web --output-dir dist-web
 *   node scripts/bundleWebArtifact.mjs dist-web dist/daily-discovery.html
 *
 * The result has no external requests at all: the JavaScript bundle is inlined
 * and the sound effects become `data:` URIs, so the file can be opened from a
 * USB stick, emailed, or dropped on any static host - useful for getting the
 * game onto a tablet without an app store.
 *
 * Output is a fragment (no <html>/<head>/<body>). Browsers wrap it themselves,
 * and hosts that supply their own document shell can embed it directly.
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';

const exportDir = process.argv[2] ?? 'dist-web';
const outFile = process.argv[3] ?? 'dist/daily-discovery.html';

const MEDIA_TYPES = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const html = readFileSync(join(exportDir, 'index.html'), 'utf8');

const scriptMatch = html.match(/<script src="([^"]+)"[^>]*><\/script>/);
if (!scriptMatch?.[1]) {
  throw new Error('could not find the bundle <script> in the Expo export');
}
const bundlePath = join(exportDir, scriptMatch[1].replace(/^\//, ''));
const bundle = readFileSync(bundlePath, 'utf8');

const styleMatch = html.match(/<style id="expo-reset">([\s\S]*?)<\/style>/);
const resetStyles = styleMatch?.[1]?.trim() ?? '';

// Every static asset becomes a data: URI keyed by the URL the bundle will ask for.
const assets = {};
const assetsDir = join(exportDir, 'assets');
let assetBytes = 0;
try {
  for (const file of walk(assetsDir)) {
    const type = MEDIA_TYPES[extname(file).toLowerCase()];
    if (!type) continue;
    const bytes = readFileSync(file);
    assetBytes += bytes.length;
    assets[`/assets/${relative(assetsDir, file).split('\\').join('/')}`] =
      `data:${type};base64,${bytes.toString('base64')}`;
  }
} catch {
  // No assets directory: nothing to inline.
}

/**
 * Runs before the bundle. `expo-audio` on web builds an `Audio` element from a
 * URL under /assets, which would 404 in a single-file page - so we hand it the
 * inlined copy instead. Media elements and fetch are patched too, in case a
 * future asset takes a different route to the network.
 */
const shim = `
(function () {
  var ASSETS = ${JSON.stringify(assets)};
  function inline(url) {
    if (typeof url !== 'string') return url;
    for (var key in ASSETS) {
      if (url.indexOf(key) !== -1) return ASSETS[key];
    }
    return url;
  }

  var NativeAudio = window.Audio;
  function InlineAudio(src) { return new NativeAudio(inline(src)); }
  InlineAudio.prototype = NativeAudio.prototype;
  window.Audio = InlineAudio;

  var descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  if (descriptor && descriptor.set) {
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: function () { return descriptor.get.call(this); },
      set: function (value) { descriptor.set.call(this, inline(value)); },
    });
  }

  var nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (input, init) {
      if (typeof input === 'string') return nativeFetch.call(this, inline(input), init);
      return nativeFetch.call(this, input, init);
    };
  }
})();
`.trim();

// `</script` may legitimately appear inside a string literal in the bundle;
// escaping the slash keeps the HTML parser from ending the tag early.
const safeBundle = bundle.replace(/<\/script/gi, '<\\/script');

// The viewport tag belongs in <head>, but this file is a fragment that hosts
// wrap themselves. Browsers honour it from the body too, so it is included as a
// safety net for hosts whose shell omits it - without it a tablet renders the
// page at desktop width.
const page = `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Daily Discovery</title>
<style>
${resetStyles}
  body {
    margin: 0;
    background: #F8FAFC;
    -webkit-tap-highlight-color: transparent;
    -webkit-text-size-adjust: 100%;
  }
  /* Nothing here is meant to be selected or dragged by a small hand. */
  #root {
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
</style>

<div id="root"></div>

<script>${shim}</script>
<script>${safeBundle}</script>
`;

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, page);

const kb = (n) => `${Math.round(n / 1024)}KB`;
console.log(`wrote ${outFile} (${kb(Buffer.byteLength(page))})`);
console.log(`  bundle ${kb(bundle.length)}, ${Object.keys(assets).length} inlined asset(s) ${kb(assetBytes)}`);
