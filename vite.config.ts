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
  server: { port: 5173 },
  // `npm run preview` serves dist/ on the LAN. `host: true` binds to all
  // interfaces (so phones/tablets can reach it) and prints every IPv4/IPv6
  // address Vite is reachable on. `strictPort` makes the URL stable across
  // sessions — important when another device has bookmarked it.
  preview: { host: true, port: 4173, strictPort: true },
});
