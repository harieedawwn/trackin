import type { Plugin } from 'vite';
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

/** After the build: writes dist/sw.js with every built file precached under a content-hash version key. */
export function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'trackin-sw',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files = walk(outDir).map((f) => relative(outDir, f).split('\\').join('/')).filter((f) => f !== 'sw.js').sort();
      const h = createHash('sha256');
      for (const f of files) h.update(f).update(readFileSync(join(outDir, f)));
      const version = h.digest('hex').slice(0, 10);
      // The second wasm variant (14 MB) is only fetched by one driver mode; the worker caches it on first use.
      const pre = files.filter((f) => !f.endsWith('vision_wasm_module_internal.wasm'));
      const tpl = readFileSync('scripts/sw-template.js', 'utf8');
      const src = tpl.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(pre));
      writeFileSync(join(outDir, 'sw.js'), src);
      writeFileSync(join(outDir, 'version.txt'), version);
    },
  };
}
