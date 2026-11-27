import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify('1.0.0'),
    __LAST_UPDATED__: JSON.stringify(buildTimestamp),
  },
  server: {
    port: 30080,
    host: '127.0.0.1',
    strictPort: false,
  },
  preview: {
    port: 30080,
    host: '127.0.0.1',
  },
});
