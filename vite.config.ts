import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildDate = new Date();
const buildTimestamp = buildDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const buildIso = buildDate.toISOString();

export default defineConfig({
  base: './',
  plugins: [
    react({
      babel: {
        configFile: false,
        babelrc: false,
        targets: {
          browsers: ['last 2 chrome versions', 'last 2 safari versions', 'last 2 edge versions'],
        },
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify('1.0.0'),
    __LAST_UPDATED__: JSON.stringify(buildTimestamp),
    __LAST_UPDATED_ISO__: JSON.stringify(buildIso),
  },
  server: {
    port: 30417,
    host: '127.0.0.1',
    strictPort: false,
    proxy: {
      '/api': {
        target: 'https://kineticdeck-gsap.fly.dev',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 30417,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'https://kineticdeck-gsap.fly.dev',
        changeOrigin: true,
      },
    },
  },
});
