import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const distEntry = resolve('dist', 'index.html');
const distFallback = resolve('dist', '404.html');

if (!existsSync(distEntry)) {
  throw new Error('Production dist/index.html was not created by Vite.');
}

// Keep root-level public references root-absolute so nested clean URLs (e.g. /destinations/kyoto)
// resolve /route-redirect.js and icons without relative-path 404s.
const rootPublicFiles = [
  'route-redirect.js',
  'favicon.svg',
  'apple-touch-icon.png',
  'manifest.json',
  'hero-lago-di-braies.jpg',
];
let entryHtml = readFileSync(distEntry, 'utf8');
for (const file of rootPublicFiles) {
  entryHtml = entryHtml.replaceAll(`"./${file}"`, `"/${file}"`);
}
writeFileSync(distEntry, entryHtml);

copyFileSync(distEntry, distFallback);
console.log('Created dist/404.html for static hosting SPA fallback.');
console.log('Verified dist/ directory for Vercel production hosting.');
