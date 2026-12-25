#!/usr/bin/env node
/**
 * Keyhan-Nameh Automated Production QA Gate Suite (v2.8+)
 * Runs integrity, PWA, chunk-splitting, asset, and VRAM-disposal checks with zero external deps.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
let failures = 0;
let passes = 0;

function check(label, ok, detail = '') {
  if (ok) {
    passes += 1;
    console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function readText(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

console.log('\n=== Keyhan-Nameh Production QA Suite ===\n');

// 1. Version consistency check
const pkg = JSON.parse(readText('package.json'));
const verTag = `v${pkg.version.replace(/\.0$/, '')}`;
check('package.json version', /^\d+\.\d+\.\d+$/.test(pkg.version), pkg.version);
check('App.tsx APP_BUILD_TAG matches', readText('src/App.tsx').includes(`APP_BUILD_TAG = '${verTag}'`), verTag);
check('vite.config.ts version matches', readText('vite.config.ts').includes(`'${verTag}'`), verTag);
check('assetTier.ts CACHE_VERSION matches', readText('src/utils/assetTier.ts').includes(`CACHE_VERSION = '${verTag}'`), verTag);
check('public/sw.js CACHE_VERSION matches', readText('public/sw.js').includes(`CACHE_VERSION = '${verTag}'`), verTag);

// 2. Service Worker syntax check
try {
  new vm.Script(readText('public/sw.js'), { filename: 'sw.js' });
  check('public/sw.js valid JS syntax', true);
} catch (err) {
  check('public/sw.js valid JS syntax', false, err.message);
}

// 3. PWA Manifest & icons
const manifest = JSON.parse(readText('public/manifest.webmanifest'));
check('manifest.webmanifest RTL/fa', manifest.lang === 'fa' && manifest.dir === 'rtl');
check('manifest.webmanifest standalone', manifest.display === 'standalone');
for (const icon of manifest.icons ?? []) {
  const iconPath = path.join(root, 'public', icon.src.replace(/^\//, ''));
  check(`PWA icon exists: ${icon.src}`, fs.existsSync(iconPath) && fs.statSync(iconPath).size > 1000);
}

// 4. Catalog integrity (64 unique objects, HTTPS sources, existing portraits)
const catDir = path.join(root, 'src/data/catalog');
const catalogIds = [];
let totalSourceUrls = 0;
let badSourceUrls = 0;
let missingPortraits = 0;

for (const fname of fs.readdirSync(catDir).filter((f) => f.endsWith('.ts') && f !== 'index.ts')) {
  const content = fs.readFileSync(path.join(catDir, fname), 'utf8');
  for (const m of content.matchAll(/^\s{4}id:\s*'([^']+)'/gm)) catalogIds.push(m[1]);
  for (const m of content.matchAll(/image:\s*'([^']+)'/g)) {
    const p = path.join(root, 'public', m[1].replace(/^\//, ''));
    if (!fs.existsSync(p)) missingPortraits += 1;
  }
  for (const m of content.matchAll(/url:\s*'([^']+)'/g)) {
    totalSourceUrls += 1;
    if (!m[1].startsWith('https://')) badSourceUrls += 1;
  }
}
const uniqueIds = new Set(catalogIds);
check('Catalog count == 64 unique IDs', catalogIds.length === 64 && uniqueIds.size === 64, `${uniqueIds.size}/${catalogIds.length}`);
check('Catalog portraits all exist', missingPortraits === 0, `${missingPortraits} missing`);
check('Catalog sources all valid HTTPS', badSourceUrls === 0 && totalSourceUrls >= 64, `${totalSourceUrls} URLs`);

// 5. universeCoords 1:1 coverage
const coordsText = readText('src/data/universeCoords.ts');
const missingCoords = [...uniqueIds].filter((id) => !coordsText.includes(`id: '${id}'`));
check('universeCoords covers all 64 catalog IDs', missingCoords.length === 0, missingCoords.join(', '));

// 6. Observatory photos exist
const obsText = readText('src/data/observatoryPhotos.ts');
const obsUrls = [...obsText.matchAll(/url:\s*'([^']+)'/g)].map((m) => m[1]);
const missingObs = obsUrls.filter((u) => !fs.existsSync(path.join(root, 'public', u.replace(/^\//, ''))));
check('Observatory photos all exist', missingObs.length === 0 && obsUrls.length >= 15, `${obsUrls.length} photos`);

// 7. Ultra 4K manifest & JPEG headers
const ultraManifestPath = path.join(root, 'public/assets/v2/ultra/manifest.json');
if (fs.existsSync(ultraManifestPath)) {
  const um = JSON.parse(fs.readFileSync(ultraManifestPath, 'utf8'));
  let badUltra = 0;
  let totalUltraBytes = 0;
  for (const f of um.files) {
    const full = path.join(root, 'public', f.path.replace(/^\//, ''));
    if (!fs.existsSync(full)) { badUltra += 1; continue; }
    const buf = fs.readFileSync(full);
    totalUltraBytes += buf.length;
    const isJpg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!isJpg || buf.length !== f.size) badUltra += 1;
  }
  check('Ultra 4K manifest & JPEG headers valid', badUltra === 0 && totalUltraBytes === um.totalBytes, `${um.count} files, ${(totalUltraBytes / (1024 * 1024)).toFixed(2)} MB`);
} else {
  check('Ultra 4K manifest exists', false);
}

// 8. VRAM & Disposal static audit
const buildersDir = path.join(root, 'src/universe/v2/builders');
let untrackedTextures = 0;
for (const fname of fs.readdirSync(buildersDir).filter((f) => f.endsWith('.ts') && f !== 'types.ts' && f !== 'index.ts')) {
  const c = fs.readFileSync(path.join(buildersDir, fname), 'utf8');
  const rawMatches = [...c.matchAll(/new THREE\.Texture\(\)/g)];
  for (const m of rawMatches) {
    const before = c.slice(Math.max(0, m.index - 24), m.index);
    if (!before.includes('trackTex(')) untrackedTextures += 1;
  }
}
check('Zero untracked placeholder THREE.Texture() in builders', untrackedTextures === 0, `${untrackedTextures} untracked`);
check('postProcessing.ts disposes bloomPass', readText('src/universe/v2/postProcessing.ts').includes('this.bloomPass.dispose()'));
const engineText = readText('src/universe/UniverseEngine.ts');
check('UniverseEngine disposes moon & v2 textures', engineText.includes('disposeMoonTextureCache()') && engineText.includes('disposeAllV2Textures()'));

// 9. Build output gates (when dist/ and dist-singlefile/ exist)
const distHtmlPath = path.join(root, 'dist/index.html');
if (fs.existsSync(distHtmlPath)) {
  const distHtml = fs.readFileSync(distHtmlPath, 'utf8');
  check('dist/index.html does NOT preload three-vendor', !distHtml.includes('three-vendor'));
  check('dist/index.html does NOT preload UniverseView', !distHtml.includes('UniverseView'));
  check('dist/index.html includes manifest.webmanifest', distHtml.includes('manifest.webmanifest'));

  const stdManifestPath = path.join(root, 'dist/asset-pack-standard.json');
  check('dist/asset-pack-standard.json emitted', fs.existsSync(stdManifestPath));
  if (fs.existsSync(stdManifestPath)) {
    const sm = JSON.parse(fs.readFileSync(stdManifestPath, 'utf8'));
    const hasUltraLeak = sm.files.some((f) => f.path.includes('/ultra/'));
    check('Standard pack excludes Ultra files', !hasUltraLeak, `${sm.count} files, ${(sm.totalBytes / (1024 * 1024)).toFixed(2)} MB`);
  }
} else {
  check('dist/index.html present (run npm run build first)', false);
}

const sfHtmlPath = path.join(root, 'dist-singlefile/index.html');
const sfAssetsDir = path.join(root, 'dist-singlefile/assets');
if (fs.existsSync(sfHtmlPath) && fs.existsSync(sfAssetsDir)) {
  const sfHtml = fs.readFileSync(sfHtmlPath, 'utf8');
  const sfJsFile = fs.readdirSync(sfAssetsDir).find((f) => f.endsWith('.js'));
  const sfJs = sfJsFile ? fs.readFileSync(path.join(sfAssetsDir, sfJsFile), 'utf8') : '';
  check('singlefile excludes manifest link', !sfHtml.includes('manifest.webmanifest'));
  check('singlefile has zero import.meta', !sfJs.includes('import.meta'));
  check('singlefile has zero dynamic import()', !/\bimport\(/.test(sfJs));
}

console.log(`\nSummary: ${passes} passed, ${failures} failed.\n`);
if (failures > 0) process.exit(1);
