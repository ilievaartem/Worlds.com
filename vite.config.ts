import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    allowedHosts: ['web'],
    proxy: {
      '/api': 'http://realtime:5174',
      '/ws': { target: 'ws://realtime:5174', ws: true },
    },
    watch: {
      usePolling: true,
      interval: 1000,
      ignored: ['**/tools/**', '**/server/**', '**/public/imported/**', '**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/dist/**'],
    },
  },
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'three'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'], react: ['react', 'react-dom', 'react-dom/client'] },
      },
    },
  },
});
