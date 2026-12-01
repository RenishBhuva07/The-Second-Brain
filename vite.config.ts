import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import mdx from '@mdx-js/rollup';
import { fileURLToPath, URL } from 'node:url';

function excludeMdxFromProductionPlugin(): Plugin {
  return {
    name: 'exclude-mdx-from-production',
    enforce: 'pre',
    apply: 'build',
    resolveId(id) {
      const cleanId = id.split('?')[0];
      if (cleanId.endsWith('.mdx')) {
        return '\0virtual:empty-mdx';
      }
    },
    load(id) {
      if (id === '\0virtual:empty-mdx') {
        return `export default function() { return null; }; export const meta = {};`;
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  server: {
    host: true,
    port: 5173,
  },
  plugins: [
    ...(command === 'build' ? [excludeMdxFromProductionPlugin()] : []),
    mdx({ providerImportSource: '@mdx-js/react' }),
    react(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('mermaid') || id.includes('cytoscape') || id.includes('elkjs') || id.includes('dagre')) {
              return 'vendor-diagrams';
            }
            if (id.includes('katex')) {
              return 'vendor-latex';
            }
            if (
              id.includes('d3-force') ||
              id.includes('d3-quadtree') ||
              id.includes('d3-dispatch') ||
              id.includes('d3-timer')
            ) {
              return 'vendor-graph';
            }
            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts';
            }
            if (id.includes('framer-motion')) {
              return 'vendor-motion';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router-dom')) {
              return 'vendor-react';
            }
          }
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
}));
