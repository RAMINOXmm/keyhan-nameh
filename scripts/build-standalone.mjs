#!/usr/bin/env node
/**
 * Builds a single, 100% self-contained offline HTML file (`dist-standalone/keyhan_nameh_v3.0.html`)
 * that runs directly from `file://` on Android Chrome / desktop with zero server and zero internet.
 *
 * - Classic <script> (no type="module", no import.meta, no dynamic import())
 * - Local Vazirmatn woff2 fonts embedded as base64 data URIs
 * - All 64 catalog portraits, hero/category cards, 16 real observatory photos, and 2K 3D textures
 *   stored ONCE in window.__KN_MEDIA__ and aliased into window.__V2_ASSETS__ (zero duplication)
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const verTag = `v${pkg.version.replace(/\.0$/, '')}`;
const outDir = path.join(root, 'dist-standalone');
const sfDir = path.join(root, 'dist-singlefile');
const pubDir = path.join(root, 'public');

console.log(`\n[1/4] Building classic single-file bundle (${verTag})...`);
execSync('npx tsc -b && npx vite build --outDir dist-singlefile', {
  stdio: 'inherit',
  env: { ...process.env, VITE_SINGLEFILE: '1' },
});

const sfAssets = path.join(sfDir, 'assets');
const jsName = fs.readdirSync(sfAssets).find((f) => f.endsWith('.js'));
const cssName = fs.readdirSync(sfAssets).find((f) => f.endsWith('.css'));
if (!jsName || !cssName) throw new Error('Missing singlefile JS or CSS output.');

let js = fs.readFileSync(path.join(sfAssets, jsName), 'utf8');
let css = fs.readFileSync(path.join(sfAssets, cssName), 'utf8');
let html = fs.readFileSync(path.join(sfDir, 'index.html'), 'utf8');

const mimeFor = (file) => {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.woff2') return 'font/woff2';
  return 'application/octet-stream';
};

console.log('[2/4] Inlining local Vazirmatn woff2 fonts into CSS...');
css = css.replace(/url\(["']?(\/fonts\/[^"')]+)["']?\)/g, (match, relUrl) => {
  const full = path.join(pubDir, relUrl.replace(/^\//, ''));
  if (!fs.existsSync(full)) return match;
  const b64 = fs.readFileSync(full).toString('base64');
  return `url("data:${mimeFor(full)};base64,${b64}")`;
});

console.log('[3/4] Packing all offline portraits, observatory photos & 2K 3D textures (deduplicated)...');
const mediaEntries = [];
let rawBytes = 0;

function walk(relDir) {
  const fullDir = path.join(pubDir, relDir);
  if (!fs.existsSync(fullDir)) return;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.posix.join(relDir, entry.name);
    const full = path.join(pubDir, rel);
    if (entry.isDirectory()) {
      // Keep standalone single-file HTML fast & phone-friendly (2K Standard pack)
      if (rel === 'assets/v2/ultra') continue;
      walk(rel);
    } else if (entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name)) {
      const buf = fs.readFileSync(full);
      rawBytes += buf.length;
      mediaEntries.push([`/${rel}`, `data:${mimeFor(full)};base64,${buf.toString('base64')}`]);
    }
  }
}

walk('images');
walk('assets/v2');

// Parse V2_ASSET_MANIFEST keys from assetManager.ts so window.__V2_ASSETS__ aliases __KN_MEDIA__ cleanly
const assetMgrSrc = fs.readFileSync(path.join(root, 'src/universe/v2/assetManager.ts'), 'utf8');
const v2Aliases = {};
const prefixMap = { P: '/assets/v2/planets', E: '/assets/v2/exoplanets', D: '/assets/v2/deep_space' };
for (const m of assetMgrSrc.matchAll(/(?:'([^']+)'|([a-z0-9_]+)):\s*\{\s*path:\s*`\$\{([PED])\}\/([^`]+)`/g)) {
  const key = m[1] || m[2];
  v2Aliases[key] = `${prefixMap[m[3]]}/${m[4]}`;
}

// Rewrite exact image path literals in JS bundle to use __KN_M("/...")
let rewrittenCount = 0;
js = js.replace(/(["'`])(\/(?:images|assets\/v2)\/[^"'`]+?\.(?:jpe?g|png|webp))\1/gi, (match, q, url) => {
  rewrittenCount += 1;
  return `__KN_M(${JSON.stringify(url)})`;
});

// Strip external/module tags from index.html and inject inline CSS + deduplicated media + classic JS
html = html.replace(/<link[^>]+rel=["']preload["'][^>]+href=["']\/fonts\/[^"']+["'][^>]*>\s*/gi, '');
html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>\s*/gi, '');
html = html.replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>\s*/gi, '');
html = html.replace(/<meta[^>]+(?:og:image|twitter:image)[^>]*>\s*/gi, '');

const bootstrapLines = [
  'window.__KN_MEDIA__={};',
  ...mediaEntries.map(([k, v]) => `window.__KN_MEDIA__[${JSON.stringify(k)}]=${JSON.stringify(v)};`),
  'window.__KN_M=function(k){return(window.__KN_MEDIA__&&window.__KN_MEDIA__[k])||k;};',
  'window.__V2_ASSETS__={};',
  ...Object.entries(v2Aliases).map(
    ([key, url]) => `if(window.__KN_MEDIA__[${JSON.stringify(url)}])window.__V2_ASSETS__[${JSON.stringify(key)}]=window.__KN_MEDIA__[${JSON.stringify(url)}];`
  ),
].join('\n');

// Escape closing script tags defensively inside inline JS payloads
const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
const safeCss = css.replace(/<\/style>/gi, '<\\/style>');

html = html.replace('</head>', () => `<style>${safeCss}</style>\n  </head>`);
html = html.replace(
  '</body>',
  () => `<script>\n${bootstrapLines}\n</script>\n<script>\n${safeJs}\n</script>\n  </body>`
);

fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `keyhan_nameh_${verTag}.html`);
fs.writeFileSync(outFile, html, 'utf8');

const finalBytes = fs.statSync(outFile).size;
console.log(`\n[4/4] Standalone build complete!`);
console.log(`  Output:         ${outFile}`);
console.log(`  Embedded media: ${mediaEntries.length} files (${(rawBytes / (1024 * 1024)).toFixed(2)} MB raw)`);
console.log(`  V2 3D aliases:  ${Object.keys(v2Aliases).length} keys`);
console.log(`  JS rewrites:    ${rewrittenCount} image literals`);
console.log(`  Final HTML:     ${(finalBytes / (1024 * 1024)).toFixed(2)} MB`);

// Final safety checks
if (html.includes('type="module"')) throw new Error('Standalone HTML must not contain type="module"');
if (js.includes('import.meta')) throw new Error('Standalone JS must not contain import.meta');
if (/\bimport\(/.test(js)) throw new Error('Standalone JS must not contain dynamic import()');
console.log('  Safety checks:  PASS (zero module/import.meta/import())\n');
