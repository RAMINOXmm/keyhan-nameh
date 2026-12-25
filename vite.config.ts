import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSingleFile = process.env.VITE_SINGLEFILE === '1';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
            manualChunks(id) {
              if (id.includes('node_modules/three')) return 'three-vendor';
              if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
                return 'react-vendor';
              }
              if (id.includes('node_modules/lucide-react')) return 'icons-vendor';
              if (id.includes('/src/universe/')) return 'universe-engine';
              return undefined;
            },
          },
        },
  },
});
