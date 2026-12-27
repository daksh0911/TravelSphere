import { existsSync, readFileSync, readdirSync } from 'node:fs';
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

// Permanent security gate: fail the build if any plaintext demo/seed password leaks into production JS bundles
const assetsDir = resolve(distDir, 'assets');
const forbiddenPasswordPattern = /(?:admin|customer|agent|hotel|transport|guide)(?:@2026|_ps2027)|Sphere(?:Admin|Customer|Agent|Hotel|Transport|Guide)@2026|(?:admin|customer|agent|hotel|transport|guide)@1234|Reset123|demo123|password123/i;
if (existsSync(assetsDir)) {
  for (const file of readdirSync(assetsDir)) {
    if (!file.endsWith('.js')) continue;
    const content = readFileSync(resolve(assetsDir, file), 'utf8');
    if (forbiddenPasswordPattern.test(content)) {
      throw new Error(`Security check failed: plaintext demo password pattern found in dist/assets/${file}`);
    }
  }
}

console.log(`Verified production dist/ entry, ${localReferences.length} local assets, and 0 leaked demo passwords.`);
