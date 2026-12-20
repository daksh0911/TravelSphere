import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve('dist');
const entryPath = resolve(distDir, 'index.html');
const fallbackPath = resolve(distDir, '404.html');

if (!existsSync(entryPath)) throw new Error('Build verification failed: dist/index.html is missing.');
if (!existsSync(fallbackPath)) throw new Error('Build verification failed: dist/404.html is missing.');

const entry = readFileSync(entryPath, 'utf8');
const fallback = readFileSync(fallbackPath, 'utf8');

if (entry.includes('/src/main.jsx') || entry.includes('src/main.jsx')) {
  throw new Error('Build verification failed: dist/index.html still points to source JSX.');
}
if (!entry.includes('./assets/') && !entry.includes('/assets/')) {
  throw new Error('Build verification failed: dist/index.html has no local production bundle.');
}
if (entry !== fallback) {
  throw new Error('Build verification failed: dist/404.html does not match dist/index.html.');
}

const localReferences = [...entry.matchAll(/(?:src|href)="((?:\.\/|\/assets\/)[^"]+)"/g)].map(([, reference]) =>
  reference.startsWith('/') ? reference.slice(1) : reference
);
const missingReferences = localReferences.filter(reference => !existsSync(resolve(distDir, reference)));
if (missingReferences.length > 0) {
  throw new Error(`Build verification failed: missing local assets: ${missingReferences.join(', ')}`);
}

console.log(`Verified production dist/ entry and ${localReferences.length} local assets.`);
