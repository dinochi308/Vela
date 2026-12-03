import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
) as { version: string };

export default defineConfig({
  base: './',
  plugins: [react()],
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
