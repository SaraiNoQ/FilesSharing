import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const policies = {};
for (const path of ['index.html','clipboard/index.html']) {
  const body = await readFile(new URL('../web/out/'+path,import.meta.url),'utf8');
  policies[path] = [...new Set([...body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([,attrs,code]) => code && !/\bsrc\s*=/i.test(attrs))
    .map(([, ,code]) => "'sha256-"+createHash('sha256').update(code).digest('base64')+"'"))].join(' ');
}
await writeFile(new URL('../web/out/next-script-hashes.json',import.meta.url), JSON.stringify(policies));
