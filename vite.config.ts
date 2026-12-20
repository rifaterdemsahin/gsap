import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const buildDate = new Date();
const buildTimestamp = buildDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const buildIso = buildDate.toISOString();

function getGitSha() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
}

const gitSha = getGitSha();

function getGitChangelog() {
  try {
    const raw = execSync('git log -n 40 --pretty=format:"%h%x1f%an%x1f%ad%x1f%s" --date=short').toString().trim();
    return raw.split('\n').filter(Boolean).map((line) => {
      const [hash, author, date, subject] = line.split('\x1f');
      return { hash, author, date, subject };
    });
  } catch {
    return [];
  }
}

const changelogEntries = getGitChangelog();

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
    {
      name: 'write-build-info',
      writeBundle() {
        fs.mkdirSync('dist', { recursive: true });
        fs.writeFileSync(
          path.join('dist', 'build-info.json'),
          JSON.stringify({ gitSha, builtAt: buildIso }, null, 2),
        );
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify('1.0.0'),
    __LAST_UPDATED__: JSON.stringify(buildTimestamp),
    __LAST_UPDATED_ISO__: JSON.stringify(buildIso),
    __GIT_SHA__: JSON.stringify(gitSha),
    __CHANGELOG_ENTRIES__: JSON.stringify(changelogEntries),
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
