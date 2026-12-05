import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { cacheVersion, serviceWorkerSource } from './pwa/serviceWorker.ts';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Public files keep their names, so the cache version must follow their bytes. */
function publicIdentities(dir: string, prefix = ''): { url: string; identity: string }[] {
  const out: { url: string; identity: string }[] = [];
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(abs).isDirectory()) {
      out.push(...publicIdentities(abs, rel));
      continue;
    }
    const url = rel.split(path.sep).join('/');
    const hash = createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 12);
    out.push({ url, identity: `${url}:${hash}` });
  }
  return out;
}

/** Writes sw.js next to the build with the exact list of files to cache offline. */
const serviceWorker = (): Plugin => ({
  name: 'vazante-service-worker',
  apply: 'build',
  generateBundle(_options, bundle) {
    const published = publicIdentities(path.resolve(root, 'public'));
    const built = Object.keys(bundle).filter((file) => file !== 'sw.js');
    const urls = [...built, ...published.map((file) => file.url)];
    const identities = [...built, ...published.map((file) => file.identity)];
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(urls, cacheVersion(identities)) });
  },
});

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
  server: {
    headers: {
      // Cross-origin isolation enables SharedArrayBuffer for the horde buffer (v0.5).
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
