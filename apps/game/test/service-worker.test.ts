import { expect, test } from 'vitest';
import { cacheVersion, serviceWorkerSource } from '../pwa/serviceWorker.ts';

const files = ['index.html', 'assets/index-abc.js', 'audio/rifle_1.ogg', 'favicon.svg'];

test('precaches the page and every built file, relative to its scope', () => {
  const source = serviceWorkerSource(files);
  expect(source).toContain('"./"');
  expect(source).toContain('"./index.html"');
  expect(source.match(/"\.\/index\.html"/g)).toHaveLength(1);
  expect(source).not.toContain('"./sw.js"');
  for (const f of files) {
    if (f !== 'index.html') expect(source).toContain(`"./${f}"`);
  }
});

test('names caches by scope, so other games on the origin keep theirs', () => {
  expect(serviceWorkerSource(files)).toContain("const PREFIX = 'vazante:' + self.registration.scope + ':';");
});

test('does not cache cross-origin requests', () => {
  const source = serviceWorkerSource(files);
  expect(source).toContain("new URL(request.url).origin !== self.location.origin");
  expect(source).not.toContain('gc.zgo.at');
  expect(source).not.toContain('goatcounter');
});

test('changes version when the build changes and not when only the order does', () => {
  expect(cacheVersion(files)).toBe(cacheVersion([...files].reverse()));
  expect(cacheVersion(files)).not.toBe(cacheVersion([...files, 'assets/index-def.js']));
  expect(cacheVersion(['audio/rifle_1.ogg:aaa'])).not.toBe(cacheVersion(['audio/rifle_1.ogg:bbb']));
});

test('is valid JavaScript', () => {
  expect(() => new Function(serviceWorkerSource(files))).not.toThrow();
});
