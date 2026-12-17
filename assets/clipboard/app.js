const $ = id => document.getElementById(id);
const endpoint = '/api/clipboard/clips';
const encoder = new TextEncoder();
const isClip = location.pathname.startsWith('/clipboard');
if (isClip) document.body.classList.add('clip-first');
let keys = { admin: '', read: '', write: '' };
let file = null, next = null, query = '', readEpoch = 0, session = 0, pendingRole = '';
const say = (id, value) => { $(id).textContent = value; };
const message = e => e instanceof Error ? e.message : '请求失败，请重试。';

async function call(path, key, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      ...options, cache: 'no-store',
      headers: { ...options.headers, Authorization: 'Bearer ' + key },
    });
  } catch { throw new Error('连接失败，请检查网络后重试。'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(res.status === 503 && path.startsWith(endpoint)
      ? '线上 Worker 尚未配置有效的剪贴板读写令牌。请在 Cloudflare 检查设置。'
      : data.error || '请求失败（HTTP ' + res.status + '）');
    error.status = res.status;
    throw error;
  }
  return data;
}

const dialog = $('token-dialog');
function credentials(role = '') {
  pendingRole = role;
  $('token-form').reset();
  say('token-status', '');
  for (const name of Object.keys(keys)) $(name + '-token').placeholder = keys[name] ? '已填写，留空保持原值' : '未填写';
  if (!dialog.open) dialog.showModal();
  (role ? $(role + '-token') : $('admin-token')).focus();
}
$('credentials').onclick = () => credentials();
$('close-dialog').onclick = () => dialog.close();
dialog.addEventListener('close', () => $('token-form').reset());

$('token-form').onsubmit = e => {
  e.preventDefault();
  const candidate = Object.fromEntries(Object.keys(keys).map(name => [name, $(name + '-token').value.trim() || keys[name]]));
  if (pendingRole && !candidate[pendingRole]) {
    say('token-status','请填写这项操作需要的令牌。');
    return;
  }
  if ([candidate.read, candidate.write].some(x => x && !/^[0-9a-f]{64}$/.test(x))) {
    say('token-status','剪贴板令牌必须是 64 位小写十六进制。');
    return;
  }
  if ((candidate.read && candidate.read === candidate.write) ||
      (candidate.admin && [candidate.read, candidate.write].includes(candidate.admin))) {
    say('token-status','管理、查看和上传令牌不能复用。');
    return;
  }
  const reload = !!candidate.read && (candidate.read !== keys.read || pendingRole === 'read');
  const role = pendingRole;
  if (candidate.read !== keys.read) clearHistory();
  keys = candidate;
  dialog.close();
  if (reload) {
    $('q').value = ''; query = '';
    void loadHistory();
  }
  if (role === 'write') say('send-status','上传令牌已填写。请确认文字后再点「同步文字」。');
  if (role === 'admin') say('file-status','管理令牌已填写。请确认文件后再上传。');
};

function clearHistory() {
  readEpoch++;
  next = null; query = ''; $('q').value = '';
  $('items').replaceChildren();
  $('more').hidden = true; $('more').disabled = false;
  $('refresh').disabled = false;
  $('search').hidden = true; $('unlock').hidden = false;
}
function clearSession() {
  session++; keys = { admin:'', read:'', write:'' };
  clearHistory();
  $('draft').value = ''; updateBytes();
  $('file-result').hidden = true; $('share-url').value = '';
  $('password').value = '';
  $('token-form').reset();
  say('history-status','填写查看令牌后，可获取其他设备上传的文字。');
  say('file-status',''); say('send-status','');
}
$('forget').onclick = () => { clearSession(); dialog.close(); };
window.addEventListener('pagehide', () => {
  clearSession();
  if (dialog.open) dialog.close();
});

function chooseFile(value) {
  file = value;
  say('file-name', file?.name || '拖曳文件到这里');
  say('file-caption', file ? '点击更换文件 · ' + new Intl.NumberFormat('zh-CN').format(file.size) + ' B' : '或点击选择一个文件');
}
$('file').onchange = () => { if ($('file').files[0]) chooseFile($('file').files[0]); };
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
drop.ondragleave = () => drop.classList.remove('drag');
drop.ondrop = e => {
  e.preventDefault(); drop.classList.remove('drag');
  if (e.dataTransfer.files.length > 1) { say('file-status','每次只能分享一个文件。'); return; }
  if (e.dataTransfer.files[0]) {
    $('file').value = '';
    chooseFile(e.dataTransfer.files[0]);
    say('file-status','');
  }
};

$('uploadForm').onsubmit = async e => {
  e.preventDefault();
  if (!file) { say('file-status','请先选择文件。'); $('file').focus(); return; }
  if (!keys.admin) { credentials('admin'); return; }
  const epoch = session, key = keys.admin;
  const data = new FormData();
  data.append('file',file);
  for (const [id, name] of [['ttl','ttlSeconds'],['downloads','maxDownloads'],['password','password']]) {
    if ($(id).value) data.append(name,$(id).value);
  }
  $('file-result').hidden = true; $('share-url').value = '';
  $('upload').disabled = true; say('file-status','正在上传文件…');
  try {
    const result = await call('/api/upload',key,{method:'POST',body:data});
    if (epoch !== session || key !== keys.admin) return;
    $('share-url').value = result.url;
    $('file-result').hidden = false;
    say('file-status','分享链接已生成。');
  } catch (error) {
    if (epoch === session && key === keys.admin) say('file-status',message(error));
  } finally { $('upload').disabled = false; }
};
$('copy-link').onclick = async () => {
  const epoch = session;
  try { await navigator.clipboard.writeText($('share-url').value); if (epoch === session) say('file-status','链接已复制。'); }
  catch { if (epoch === session) { $('share-url').select(); say('file-status','浏览器不允许自动复制，请手动复制选中的链接。'); } }
};

function updateBytes() {
  const size = encoder.encode($('draft').value).length;
  say('bytes',size.toLocaleString('zh-CN') + ' B / 16 KiB');
  $('bytes').classList.toggle('over',size > 16384);
}
$('draft').oninput = updateBytes;
$('paste').onclick = async () => {
  const epoch = session, area = $('draft'), original = area.value;
  const start = area.selectionStart, end = area.selectionEnd;
  try {
    const value = await navigator.clipboard.readText();
    if (epoch !== session || area.value !== original) return;
    if (!value) { say('send-status','剪贴板里没有可粘贴的文字。'); return; }
    area.setRangeText(value,start,end,'end'); updateBytes();
    say('send-status','已粘贴，尚未上传。');
  } catch {
    if (epoch === session) say('send-status','浏览器未允许读取剪贴板。请在输入框按 Ctrl+V、⌘V，或长按粘贴。');
  }
  if (epoch === session) area.focus();
};
$('compose').onsubmit = async e => {
  e.preventDefault();
  const area = $('draft'), value = area.value;
  if (!value.trim()) { say('send-status','请输入或粘贴文字。'); area.focus(); return; }
  if (encoder.encode(value).length > 16384) { say('send-status','文字超过 16 KiB，请缩短后再发送。'); return; }
  if (!keys.write) { credentials('write'); return; }
  const epoch = session, key = keys.write;
  $('send').disabled = true; say('send-status','同步中…');
  try {
    await call(endpoint,key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:value})});
    if (epoch !== session || key !== keys.write) return;
    if (area.value === value) { area.value = ''; updateBytes(); }
    say('send-status',keys.read ? '已同步，可在其他设备刷新历史获取。' : '已同步。填入查看令牌即可在本页读取历史。');
    if (keys.read) void loadHistory();
  } catch (error) {
    if (epoch === session && key === keys.write) say('send-status',message(error));
  } finally { $('send').disabled = false; }
};

function makeRow(item) {
  const li = document.createElement('li');
  const date = new Date(item.created_at), time = document.createElement('time');
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const body = document.createElement('p'); body.textContent = item.content;
  const buttons = document.createElement('div'); buttons.className = 'clip-actions';
  function action(label,fn) {
    const b = document.createElement('button'); b.type='button'; b.textContent=label;
    b.onclick = async () => {
      const epoch = session, key = keys.read;
      if (!key) return;
      b.disabled = true;
      try { await fn(epoch,key); }
      catch (error) { if (epoch === session && key === keys.read) say('history-status',message(error)); }
      finally { b.disabled = false; }
    };
    buttons.append(b);
  }
  action('复制',async (epoch,key) => {
    try { await navigator.clipboard.writeText(item.content); }
    catch {
      if (epoch === session && key === keys.read) {
        const range = document.createRange(); range.selectNodeContents(body);
        const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
        say('history-status','浏览器未允许自动复制，请手动复制选中的文字。');
      }
      return;
    }
    if (epoch === session && key === keys.read) say('history-status','文字已复制。');
  });
  action('删除',async (epoch,key) => {
    if (!confirm('从所有设备共享的历史中删除这条记录？')) return;
    await call(endpoint + '/' + item.id,key,{method:'DELETE'});
    if (epoch === session && key === keys.read) {
      void loadHistory();
      say('history-status','记录已删除。正在刷新…');
    }
  });
  li.append(time,body,buttons); return li;
}

async function loadHistory(append = false) {
  if (!keys.read) return;
  const epoch = ++readEpoch, key = keys.read;
  const params = new URLSearchParams();
  if (append && next) params.set('before',next);
  const term = query;
  $('refresh').disabled = true; $('more').disabled = true;
  if (!append) { next = null; $('more').hidden = true; }
  say('history-status','正在读取同步记录…');
  try {
    const data = await call(endpoint + '?' + params,key,{headers:{'X-Clip-Search':encodeURIComponent(term)}});
    if (epoch !== readEpoch || key !== keys.read) return;
    const rows = data.items.map(makeRow);
    if (append) $('items').append(...rows); else $('items').replaceChildren(...rows);
    next = data.next;
    $('more').hidden = !next; $('search').hidden = false; $('unlock').hidden = true;
    say('history-status',$('items').children.length ? '' : term ? '没有匹配的记录。' : '还没有同步记录。');
  } catch (error) {
    if (epoch !== readEpoch || key !== keys.read) return;
    if (error.status === 401 || error.status === 503) {
      clearHistory();
      if (error.status === 401) keys.read = '';
    }
    say('history-status',message(error));
  } finally {
    if (epoch === readEpoch) { $('refresh').disabled = false; $('more').disabled = false; }
  }
}
$('unlock').onclick = () => credentials('read');
$('refresh').onclick = () => keys.read ? loadHistory() : credentials('read');
$('more').onclick = () => { if (next) void loadHistory(true); };
$('search').onsubmit = e => { e.preventDefault(); query = $('q').value; void loadHistory(); };
