import type { Env } from './types';

const MAX_TEXT = 16_384;
const MAX_BODY = 100_000;
const TTL = 7 * 86400 * 1000;
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
};
const out = (status: number, body: object) => Response.json(body,{status, headers});
const encoder = new TextEncoder();
function same(a: string, b: string) {
  if (!/^[0-9a-f]{64}$/.test(a) || !/^[0-9a-f]{64}$/.test(b)) return false;
  let diff = 0;
  for(let i=0;i<64;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function parse(req: Request) {
  if(!req.body) throw 400;
  const reader=req.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[]=[];
  let n=0;
  while(true){
    const {done,value}=await reader.read();
    if(done) break;
    n+=value.length;
    if(n>MAX_BODY){await reader.cancel();throw 413;}
    chunks.push(new Uint8Array(value));
  }
  try { return JSON.parse(await new Blob(chunks).text()); } catch { throw 400; }
}
export async function handleClipboard(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path === '/clipboard' || path.startsWith('/clipboard/')) {
    if ((req.method !== 'GET' && req.method !== 'HEAD') ||
        !['/clipboard','/clipboard/','/clipboard/app.js','/clipboard/style.css','/clipboard/mark.svg','/clipboard/folder.svg','/clipboard/ribbon.svg','/clipboard/motion.js'].includes(path)) {
      return out(404,{error:'未找到资源'});
    }
    const assetUrl = new URL(path === '/clipboard' || path === '/clipboard/' ? '/clipboard/index.html' : path, url.origin);
    const asset = await env.ASSETS.fetch(new Request(assetUrl, {method:req.method}));
    const safe = new Headers(asset.headers);
    for (const [key,val] of Object.entries(headers)) safe.set(key,val);
    return new Response(asset.body,{status:asset.status,headers:safe});
  }
  const read = env.CLIPBOARD_READ_TOKEN ?? '';
  const upload = env.CLIPBOARD_WRITE_TOKEN ?? '';
  if (!/^[0-9a-f]{64}$/.test(read) || !/^[0-9a-f]{64}$/.test(upload) ||
      read === upload || read === env.ADMIN_TOKEN || upload === env.ADMIN_TOKEN) {
    return out(503,{error:'剪贴板尚未配置'});
  }
  const auth=req.headers.get('Authorization')??'';
  const token=auth.startsWith('Bearer ')?auth.slice(7):'';
  const write=req.method==='POST';
  if(!same(token,write?upload:read)) return out(401,{error:'令牌无效'});
  const cutoff=Date.now()-TTL;
  try {
    if(url.pathname==='/api/clipboard/clips' && req.method==='GET'){
      const before=url.searchParams.get('before')??String(Number.MAX_SAFE_INTEGER);
      if(!/^\d{1,16}$/.test(before)||!Number.isSafeInteger(+before)||+before<1) return out(400,{error:'页码无效'});
      let q; try { q=decodeURIComponent(req.headers.get('X-Clip-Search')??'').slice(0,120); } catch { return out(400,{error:'搜索词无效'}); }
      const {results}=await env.DB.prepare('SELECT id,content,created_at FROM clipboard_entries WHERE id < ? AND created_at >= ? AND instr(content,?) > 0 ORDER BY id DESC LIMIT 31').bind(+before,cutoff,q).all();
      return out(200,{items:results.slice(0,30),next:results.length>30?results[29].id:null});
    }
    if(url.pathname==='/api/clipboard/clips' && write){
      if(req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/json') return out(415,{error:'请发送 JSON'});
      const value=await parse(req);
      const content=value?.text;
      if(typeof content!=='string'||!content.trim()) return out(400,{error:'没有可同步的文字'});
      if(encoder.encode(content).length>MAX_TEXT) return out(413,{error:'文字超过 16 KiB'});
      const row=await env.DB.prepare('INSERT INTO clipboard_entries(content,created_at) VALUES (?,?) RETURNING id').bind(content,Date.now()).first();
      return row ? out(201,{id:row.id}) : out(500,{error:'服务暂不可用'});
    }
    const match=url.pathname.match(/^\/api\/clipboard\/clips\/([1-9]\d{0,15})$/);
    if(match&&req.method==='DELETE'&&Number.isSafeInteger(+match[1])){
      const result=await env.DB.prepare('DELETE FROM clipboard_entries WHERE id=?').bind(+match[1]).run();
      return result.meta.changes?out(200,{ok:true}):out(404,{error:'记录不存在'});
    }
    return out(404,{error:'未找到接口'});
  } catch(e) {
    return e===400?out(400,{error:'JSON 无效'}):e===413?out(413,{error:'请求过大'}):out(500,{error:'服务暂不可用'});
  }
}

export async function cleanupClipboard(env: Env): Promise<void> {
  await env.DB.prepare('DELETE FROM clipboard_entries WHERE created_at < ?').bind(Date.now()-TTL).run();
}
