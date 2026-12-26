import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': join(import.meta.dirname, 'web', 'src') } },
  server: { proxy: { '/api': { target: 'http://localhost:8765', changeOrigin: false } } },
  test: { root: '.' },
});
