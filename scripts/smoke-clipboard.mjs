import assert from 'node:assert/strict';
// Run ONLY against a disposable local Worker/D1/R2 instance.
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.protocol, 'http:');
const { ADMIN_TOKEN: admin, CLIPBOARD_READ_TOKEN: read, CLIPBOARD_WRITE_TOKEN: write } = process.env;
assert(admin && read && write);
async function call(path, status, { method='GET', token, body, headers={} }={}) {
  const res = await fetch(new URL(path,base), { method, body, headers:{...headers,...(token?{authorization:'Bearer '+token}:{})} });
  if (res.status !== status) assert.fail(path+': expected '+status+', got '+res.status+' '+await res.text());
  return res;
}
const home=await (await call('/',200)).text();
assert.match(home,/id="uploadForm"/);
assert.match(home,/id="compose"/);
const page=await call('/clipboard',200);
assert.match(await page.text(),/id="compose"/);
assert.match((await call('/',200)).headers.get('content-security-policy'),/script-src 'self'/);
assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
const chunk=home.match(/src="(\/_next\/static\/[^"]+\.js)"/)?.[1];
assert.ok(chunk);
assert.match((await call(chunk,200)).headers.get('cache-control'),/immutable/);
await call('/media/folder.svg',200);
await call('/clipboard/index.html',404);
await call('/next-script-hashes.json',404);
await call('/healthz',200);
const clips='/api/clipboard/clips';
const post=(token,text)=>({method:'POST',token,body:JSON.stringify({text}),headers:{'content-type':'application/json'}});
await call(clips,401);
await call(clips,401,{token:admin});
await call(clips,401,{token:write});
await call(clips,401,post(read,'denied'));
await call('/api/shares',401,{token:read});
const form=new FormData();
form.set('file',new File(['original file payload'],'regression.txt',{type:'text/plain'}));
form.set('password','smoke-only');
form.set('maxDownloads','1');
const share=await (await call('/api/upload',201,{method:'POST',token:admin,body:form})).json();
const path='/s/'+share.token;
assert.match(await (await call(path,200)).text(),/需要密码/);
assert.equal(await (await call(path,200,{headers:{'x-share-password':'smoke-only'}})).text(),'original file payload');
await call(path,410);
const list=await (await call('/api/shares',200,{token:admin})).json();
assert(list.shares.some(x=>x.token===share.token));
await call('/api/shares/'+share.token+'?deleteObject=1',200,{method:'DELETE',token:admin});
const text='中文 👋\n<b>plain text</b> smoke-'+crypto.randomUUID();
await call(clips,413,post(write,'中'.repeat(6000)));
const {id}=await (await call(clips,201,post(write,text))).json();
try {
  const res=await call(clips,200,{token:read,headers:{'X-Clip-Search':encodeURIComponent(text.split('smoke-')[1])}});
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.deepEqual((await res.json()).items.map(x=>x.content),[text]);
  await call(clips+'/'+id,401,{method:'DELETE',token:write});
} finally {
  await call(clips+'/'+id,200,{method:'DELETE',token:read});
}
console.log('FilesSharing: file upload/password/download limit/list/revoke and clipboard routing/auth/upload/search/delete passed.');
