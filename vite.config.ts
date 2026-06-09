import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
      shared: fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  // In dev the React app runs on :5173 and the Bun API server runs on
  // :$GCB_PORT (default 47174). Proxy `/api` to it so the client can use
  // same-origin relative `/api/...` URLs in both dev and prod (no CORS).
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.GCB_PORT ?? '47174'}`,
        changeOrigin: true,
      },
    },
  },
  // `npm run preview` serves dist/ on the LAN. `host: true` binds to all
  // interfaces (so phones/tablets can reach it) and prints every IPv4/IPv6
  // address Vite is reachable on. `strictPort` makes the URL stable across
  // sessions — important when another device has bookmarked it.
  preview: { host: true, port: 4173, strictPort: true },
});
