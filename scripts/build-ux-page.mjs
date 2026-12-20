#!/usr/bin/env node
// 🧭 Bundles src/uxImprovements/page.ts into one self-contained HTML file:
// public/ux-improvements.html (served at /ux-improvements.html and /ux).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const template = fs.readFileSync(path.join(root, 'src/uxImprovements/template.html'), 'utf8');

const result = await build({
  entryPoints: [path.join(root, 'src/uxImprovements/page.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: false,
  write: false,
  legalComments: 'none',
});

// Keep "</script>" out of the inline bundle.
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = template.replace('/*__UX_PICKER_BUNDLE__*/', () => js);
const out = path.join(root, 'public/ux-improvements.html');
fs.writeFileSync(out, html);
console.log(`✅ Wrote ${path.relative(root, out)} (${(html.length / 1024).toFixed(1)} kB)`);
