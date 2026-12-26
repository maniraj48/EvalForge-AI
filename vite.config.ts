import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Do not preload heavy vendor chunks on first load; lazy routes pull
    // them only when a page actually needs charts/markdown/pdf.
    modulePreload: {
      resolveDependencies: (_url, deps) =>
        deps.filter((dep) => !/vendor-(charts|markdown|pdf)/.test(dep)),
    },
    rollupOptions: {
      output: {
        // Split heavy vendor libraries into cacheable chunks; route pages
        // are additionally lazy-loaded in src/App.tsx.
        manualChunks: (id: string) => {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router-dom|scheduler)\//.test(id))
            return 'vendor-react';
          if (id.includes('node_modules/recharts/') || id.includes('node_modules/d3-'))
            return 'vendor-charts';
          if (
            id.includes('node_modules/react-markdown/') ||
            id.includes('node_modules/remark-') ||
            id.includes('node_modules/mdast-') ||
            id.includes('node_modules/micromark') ||
            id.includes('node_modules/hast-') ||
            id.includes('node_modules/unified/')
          )
            return 'vendor-markdown';
          if (id.includes('node_modules/jspdf')) return 'vendor-pdf';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
