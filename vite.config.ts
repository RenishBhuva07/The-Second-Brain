import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import mdx from '@mdx-js/rollup';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
  },
  plugins: [mdx({ providerImportSource: '@mdx-js/react' }), react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
