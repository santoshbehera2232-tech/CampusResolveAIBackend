import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoEnvExists = fs.existsSync(path.resolve(__dirname, '../.env'));

export default defineConfig(({ command }) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production';
  }
  return {
    envDir: monorepoEnvExists ? '..' : '.',
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true
        },
        '/sitemap.xml': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true
        },
        '/robots.txt': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true
        }
      }
    },
    ssr: {
      noExternal: ['react-helmet-async']
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules') && !this?.getModuleInfo?.(id)?.isEntry) {
              if (id.includes('lucide-react')) return 'icons';
              if (id.includes('@supabase')) return 'supabase';
            }
          }
        }
      }
    }
  };
});
