import { defineConfig } from 'vite';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export default defineConfig({
  root: '.',
  publicDir: 'public',
  server: {
    port: 5173,
    headers: SECURITY_HEADERS,
    proxy: {
      '/api': {
        target: 'https://www.tesimok.my.id',
        changeOrigin: true,
        secure: true,
      },
    },
  },
  preview: {
    headers: SECURITY_HEADERS,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
