import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // Local development talks to the live API, which already allows
    // localhost:3000; add ?mock to the URL to stage canned answers instead.
    proxy: {
      '/api': { target: 'https://minnebo-ai.vercel.app', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
  },
});
