import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSingleFile = process.env.VITE_SINGLEFILE === '1';

function walkPublicFiles(rootDir: string, relDir: string, out: Array<{ path: string; size: number }>) {
  const fullDir = path.join(rootDir, relDir);
  if (!fs.existsSync(fullDir)) return;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.posix.join(relDir, entry.name);
    const full = path.join(rootDir, rel);
    if (entry.isDirectory()) {
      // Never mix future ultra pack into the standard manifest
      if (rel === 'assets/v2/ultra') continue;
      walkPublicFiles(rootDir, rel, out);
    } else if (entry.isFile()) {
      out.push({ path: `/${rel}`, size: fs.statSync(full).size });
    }
  }
}

function buildStandardManifestJson(): string {
  const pubDir = path.resolve(__dirname, 'public');
  const files: Array<{ path: string; size: number }> = [];
  walkPublicFiles(pubDir, 'assets/v2', files);
  walkPublicFiles(pubDir, 'images', files);
  files.sort((a, b) => a.path.localeCompare(b.path));
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  return JSON.stringify({
    version: 'v2.8',
    tier: 'standard',
    count: files.length,
    totalBytes,
    files,
  });
}

function pwaHeadPlugin(): Plugin {
  return {
    name: 'keyhan-nameh-pwa-head',
    transformIndexHtml(html) {
      if (isSingleFile) return html;
      const tags = [
        '    <link rel="manifest" href="/manifest.webmanifest" />',
        '    <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />',
        '    <meta name="mobile-web-app-capable" content="yes" />',
        '    <meta name="apple-mobile-web-app-capable" content="yes" />',
        '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
        '    <meta name="apple-mobile-web-app-title" content="کیهان‌نامه" />',
      ].join('\n');
      return html.replace('</head>', `${tags}\n  </head>`);
    },
    configureServer(server) {
      if (isSingleFile) return;
      server.middlewares.use('/asset-pack-standard.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(buildStandardManifestJson());
      });
    },
    generateBundle() {
      if (isSingleFile) return;
      this.emitFile({
        type: 'asset',
        fileName: 'asset-pack-standard.json',
        source: buildStandardManifestJson(),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pwaHeadPlugin()],
  define: {
    __IS_SINGLEFILE__: JSON.stringify(isSingleFile),
    __APP_VERSION__: JSON.stringify('v2.8'),
  },
  resolve: {
    alias: {
      '@routeViews': path.resolve(
        __dirname,
        isSingleFile
          ? 'src/components/routeViews.singlefile.ts'
          : 'src/components/routeViews.ts'
      ),
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: isSingleFile
      ? {
          output: {
            codeSplitting: false,
          },
        }
      : {
          output: {
            // Only split node_modules vendors cleanly so Rolldown never hoists
            // shared app helpers (format/catalog) into the lazy Three.js/universe chunk.
            codeSplitting: {
              groups: [
                {
                  name: 'react-vendor',
                  test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                  priority: 30,
                },
                {
                  name: 'icons-vendor',
                  test: /node_modules[\\/]lucide-react[\\/]/,
                  priority: 25,
                },
                {
                  name: 'three-vendor',
                  test: /node_modules[\\/]three[\\/]/,
                  priority: 20,
                },
              ],
            },
          },
        },
  },
});
