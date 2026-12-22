import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function collectDistRelativeUrls(distDir: string, currentDir = distDir): string[] {
  const results: string[] = [];
  if (!fs.existsSync(currentDir)) return results;
  for (const entry of fs.readdirSync(currentDir, {withFileTypes: true})) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDistRelativeUrls(distDir, fullPath));
    } else if (entry.isFile()) {
      const rel = path.relative(distDir, fullPath).replace(/\\/g, '/');
      if (rel === 'sw.js') continue;
      results.push(`./${rel}`);
    }
  }
  return results;
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and injects full precache file list into dist/sw.js
      // so the complete app shell & local assets are cached for 100% offline launch.
      {
        name: 'copy-unbundled-src-assets-and-precache-sw',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const swPath = path.join(distDir, 'sw.js');
          if (fs.existsSync(swPath)) {
            const precacheUrls = Array.from(
              new Set(['./', ...collectDistRelativeUrls(distDir)])
            );
            const swSrc = fs.readFileSync(swPath, 'utf-8');
            const updatedSw = swSrc.replace(
              /self\.__PRECACHE_URLS__\s*=\s*\[[^\]]*\];/,
              `self.__PRECACHE_URLS__ = ${JSON.stringify(precacheUrls)};`
            );
            fs.writeFileSync(swPath, updatedSw, 'utf-8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-three',
                test: /node_modules[\\/]three[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-firebase',
                test: /node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
