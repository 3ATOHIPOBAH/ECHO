import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  const env = loadEnv(mode, __dirname, 'VITE_');
  if (pages) {
    const value = env.VITE_API_URL?.trim();
    const url = value ? new URL(value) : undefined;
    if (!url || url.protocol !== 'https:' ||
        (value !== url.origin && value !== url.origin + '/')) {
      throw new Error('VITE_API_URL must be an HTTPS origin for the GitHub Pages build');
    }
  }

  return {
    base: pages ? '/ECHO/' : '/',
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});