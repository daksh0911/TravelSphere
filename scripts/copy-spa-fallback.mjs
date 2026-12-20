import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const buildDir = resolve('dist');
const entryPath = resolve(buildDir, 'index.html');
const fallbackPath = resolve(buildDir, '404.html');

if (!existsSync(entryPath)) {
  throw new Error('Production dist/index.html was not created by Vite.');
}

copyFileSync(entryPath, fallbackPath);
console.log('Created dist/404.html for static hosting SPA fallback.');
