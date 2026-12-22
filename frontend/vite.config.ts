import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({mode})=>({
  build: mode==='pages' ? {
    modulePreload:false,
    rollupOptions:{output:{inlineDynamicImports:true}},
  } : {},
  plugins: [react()],
  preview: { proxy: { "/api": "http://127.0.0.1:8000" } },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
}));

