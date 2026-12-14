import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string };

/**
 * Bundles pdfjs-dist CMap files locally (zero CDN) so CJK PDFs decode offline
 * in both `vite dev` and production builds (`dist/cmaps/`).
 */
function pdfjsCmapsPlugin(): Plugin {
  const srcDir = path.resolve(process.cwd(), 'node_modules/pdfjs-dist/cmaps');
  let outDir = 'dist';

  return {
    name: 'vela-pdfjs-cmaps',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use('/cmaps', (req, res, next) => {
        const raw = (req.url ?? '').split('?')[0].replace(/^\/+/, '');
        if (!raw || raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
          next();
          return;
        }
        const filePath = path.join(srcDir, raw);
        if (!existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(readFileSync(filePath));
      });
    },
    closeBundle() {
      if (!existsSync(srcDir)) return;
      const targetDir = path.resolve(process.cwd(), outDir, 'cmaps');
      mkdirSync(targetDir, { recursive: true });
      for (const entry of readdirSync(srcDir)) {
        if (!entry.endsWith('.bcmap')) continue;
        copyFileSync(path.join(srcDir, entry), path.join(targetDir, entry));
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), pdfjsCmapsPlugin()],
  define: {
    // Single source of truth for the app version shown in Settings and the
    // What's New gate (matches package.json / tauri.conf.json / Cargo.toml).
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    port: 5173,
    open: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-markdown': ['react-markdown', 'remark-gfm'],
          'vendor-highlight': ['rehype-highlight'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
});
