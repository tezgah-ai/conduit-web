import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.API_URL ?? 'http://127.0.0.1:8000';
const proxy = {
  '/api': api,
  // Arama motorları bu iki dosyayı sitenin kökünden ister; ikisini de API üretir.
  '^/(sitemap\\.xml|robots\\.txt)(\\?.*)?$': {
    target: api,
    changeOrigin: true,
    rewrite: (path: string) => `/api${path}`,
  },
};

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
