import {sitePlugin} from './tools/sitePlugin';
import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';

export default defineConfig({
  plugins: [sitePlugin(),{
    name: 'world-packets',
    configureServer(server) {
      // Imports publish new content hashes while the large asset tree is
      // excluded from polling. Vite's startup list can be out of date.
      server.middlewares.use((req,res,next)=>{
        const path=req.url?.split('?')[0]??'';
        if(req.method!=='GET'||!/^\/imported\/(worlds\/[a-f0-9]{24}\.json|textures\/[a-zA-Z0-9_-]+\.png)$/.test(path))return next();
        const file=createReadStream(join(server.config.publicDir,path));
        file.once('error',()=>{
          if(res.headersSent){res.destroy();return;}
          res.statusCode=404;res.end();
        });
        file.once('open',()=>{
          res.setHeader('Content-Type',path.endsWith('.json')?'application/json':'image/png');
          res.setHeader('X-Content-Type-Options','nosniff');
          file.pipe(res);
        });
        res.on('close',()=>file.destroy());
      });
    },
  }],
  server: {
    // A rebuild or edit during a long QA run must not reload the active scene.
    hmr: process.env.WORLDS_QA === '1' ? false : undefined,
    allowedHosts: ['web'],
    proxy: {
      '/api': 'http://realtime:5174',
      '/ws': { target: 'ws://realtime:5174', ws: true },
    },
    watch: {
      usePolling: true,
      interval: 1000,
      ignored: ['**/client/out/**', '**/client/.next/**', '**/tools/**', '**/server/**', '**/public/imported/**', '**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/dist/**'],
    },
  },
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'three','three/examples/jsm/controls/OrbitControls.js'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'], react: ['react', 'react-dom', 'react-dom/client'] },
      },
    },
  },
});
