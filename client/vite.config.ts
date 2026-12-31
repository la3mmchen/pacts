import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Keep the browser's Host: the API refuses requests from other origins.
  server: { port: 3010, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:3011', changeOrigin: false } } },
});
