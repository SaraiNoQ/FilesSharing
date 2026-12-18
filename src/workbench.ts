import type { Env } from './types';

const baseHeaders = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};
let exportPolicies: Promise<Record<string,string>> | undefined;
async function policies(env: Env, origin: string) {
  return exportPolicies ??= env.ASSETS.fetch(new Request(new URL('/next-script-hashes.json', origin)))
    .then(async response => {
      if (!response.ok) throw new Error('Missing web asset manifest; run npm run build.');
      return response.json<Record<string,string>>();
    }).catch(error => { exportPolicies=undefined; throw error; });
}

export function isWorkbenchPath(path: string) {
  return path==='/' || path==='/clipboard' || path==='/clipboard/' ||
    path.startsWith('/_next/static/') || /^\/media\/(mark|folder|ribbon)\.svg$/.test(path);
}
export async function workbench(request: Request, env: Env, url: URL) {
  const page=url.pathname==='/'?'index.html':/^\/clipboard\/?$/.test(url.pathname)?'clipboard/index.html':'';
  const assetURL=new URL(page?'/'+page:url.pathname,url.origin);
  const asset=await env.ASSETS.fetch(new Request(assetURL,{method:request.method}));
  const headers=new Headers(asset.headers);
  for(const [key,val] of Object.entries(baseHeaders)) headers.set(key,val);
  if (!page && url.pathname.startsWith('/_next/static/') && asset.ok) {
    headers.set('Cache-Control','public, max-age=31536000, immutable');
  }
  if (page) {
    const hashes=(await policies(env,url.origin))[page];
    if (!hashes) throw new Error('Missing Next.js script hashes.');
    headers.set('Cache-Control','no-store');
    headers.set('Content-Security-Policy',[
      "default-src 'none'", "script-src 'self' "+hashes,
      "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
      "connect-src 'self'", "font-src 'self'", "base-uri 'none'",
      "frame-ancestors 'none'", "form-action 'none'", "object-src 'none'",
    ].join('; '));
  }
  return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers});
}
