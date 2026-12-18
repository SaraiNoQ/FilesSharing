const $ = id => document.getElementById(id);
const endpoint = '/api/clipboard/clips';
const encoder = new TextEncoder();
let motion = {};
import('./motion.js').then(mod => { motion = mod.motion; motion.init(); }).catch(() => {});
const tokenStorage = 'files-sharing:tokens:v1';
const emptyKeys = () => ({admin:'',read:'',write:''});
function readStoredKeys(raw) {
  try {
    const saved=JSON.parse(raw), result=emptyKeys();
    for (const role of Object.keys(result)) {
      if (typeof saved?.[role]==='string' &&
          (role==='admin' || /^[0-9a-f]{64}$/.test(saved[role]))) result[role]=saved[role];
    }
    return result;
  } catch { return emptyKeys(); }
}
function loadStoredKeys() {
  try { return readStoredKeys(localStorage.getItem(tokenStorage)); }
  catch { return emptyKeys(); }
}
function persistKeys() {
  try {
    if (Object.values(keys).some(Boolean)) localStorage.setItem(tokenStorage,JSON.stringify(keys));
    else localStorage.removeItem(tokenStorage);
    return true;
  } catch { return false; }
}
let keys = loadStoredKeys();
let historyReady = false, file = null, next = null, query = '', readEpoch = 0, session = 0, pendingRole = '';
const say = (id, value, tone = 'neutral') => {
  const element = $(id);
  element.textContent = value;
  element.dataset.tone = tone;
};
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
  const roles = {
    admin:['输入管理令牌','需要部署者提供的文件分享管理令牌。'],
    read:['解锁剪贴板历史','需要部署者提供的剪贴板查看令牌。'],
    write:['输入上传令牌','需要部署者提供的剪贴板上传令牌。'],
  };
  say('token-title',roles[role]?.[0] || '管理令牌');
  say('token-help',roles[role]?.[1] || '');
  $('token-help').hidden=!role;
  $('token-local').hidden=!!role;
  $('forget').hidden=!!role;
  for (const name of Object.keys(keys)) $(name+'-field').hidden=!!role && name!==role;
  $('show-keys').checked = false;
  tokenVisibility();
  $('token-form').reset();
  say('token-status', '');
  for (const name of Object.keys(keys)) $(name + '-token').placeholder = keys[name] ? '已填写，留空保持原值' : '未填写';
  if (!dialog.open) { dialog.showModal(); motion.dialog?.(dialog); }
  (role ? $(role + '-token') : $('admin-token')).focus();
}
$('credentials').onclick = () => credentials();
$('close-dialog').onclick = () => dialog.close();
dialog.addEventListener('close', () => $('token-form').reset());
function tokenVisibility() { for (const name of Object.keys(keys)) $(name + '-token').type = $('show-keys').checked ? 'text' : 'password'; }
$('show-keys').onchange = tokenVisibility;

$('token-form').onsubmit = e => {
  e.preventDefault();
  const candidate = Object.fromEntries(Object.keys(keys).map(name => [name, $(name + '-token').value.trim() || keys[name]]));
  if (pendingRole && !candidate[pendingRole]) {
    say('token-status','请填写这项操作需要的令牌。');
    return;
  }
  if ([candidate.read, candidate.write].some(x => x && !/^[0-9a-f]{64}$/.test(x))) {
    say('token-status','剪贴板令牌必须是 64 位小写十六进制。','error');
    return;
  }
  if ((candidate.read && candidate.read === candidate.write) ||
      (candidate.admin && [candidate.read, candidate.write].includes(candidate.admin))) {
    say('token-status','管理、查看和上传令牌不能复用。','error');
    return;
  }
  const reload = !!candidate.read && (candidate.read !== keys.read || pendingRole === 'read');
  const role = pendingRole;
  if (candidate.read !== keys.read) clearHistory();
  keys = candidate;
  updateActions(); updateHistoryControls();
  const saved=persistKeys();
  dialog.close();
  if (!saved) {
    const notices = {admin:'file-status',write:'send-status',read:'history-status'};
    say(notices[role] || 'send-status','浏览器阻止了本地保存，刷新后需重新填写。');
  }
  if (reload) {
    $('q').value = ''; query = '';
    void loadHistory();
  }
  if (saved && role === 'write') say('send-status','');
  if (saved && role === 'admin') say('file-status','');
};

function clearHistory() {
  readEpoch++; activeRequest?.abort(); activeRequest=null;
  closeSearch(false); closeMenu(); records.clear(); $('refresh').classList.remove('spinning');$('refresh').removeAttribute('aria-busy');$('items').removeAttribute('aria-busy');
  next = null; query = ''; $('q').value = '';
  $('items').replaceChildren();
  $('more').hidden = true; $('more').disabled = false;
  $('refresh').disabled = false;
  historyReady = false; $('search').hidden = true; $('history-title').hidden = false; updateHistoryControls();
}
function clearSession() {
  session++; keys = emptyKeys();
  clearHistory(); updateActions();
  $('token-form').reset();
  say('history-status','');
}
$('forget').onclick = () => {
  clearSession();
  if (!persistKeys()) {
    for (const role of Object.keys(keys)) $(role + '-token').placeholder = '未填写';
    say('token-status','浏览器未允许清除本地存储。请在浏览器中清除本站数据。');
    return;
  }
  dialog.close();
};
window.addEventListener('pagehide', () => {
  clearSession();
  $('draft').value=''; updateBytes();
  $('share-url').value=''; $('file-result').hidden=true; $('uploadForm').hidden=false;
  $('password').value='';
  for (const modal of document.querySelectorAll('dialog[open]')) modal.close();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    keys=loadStoredKeys(); updateActions(); updateHistoryControls();
    if (keys.read) void loadHistory();
  }
});
window.addEventListener('storage', event => {
  if (event.key!==null && event.key!==tokenStorage) return;
  const candidate=loadStoredKeys();
  if (Object.keys(keys).every(role=>keys[role]===candidate[role])) return;
  session++;
  if (candidate.read!==keys.read) clearHistory();
  keys=candidate; updateActions();updateHistoryControls();
  if (keys.read && !historyReady) void loadHistory();
});
function invalidate(role,key) {
  keys[role]=''; updateActions(); updateHistoryControls();
  // Do not erase a newer token saved from a different tab.
  try {
    const saved=loadStoredKeys();
    if (saved[role]!==key) return;
    saved[role]='';
    if (Object.values(saved).some(Boolean)) localStorage.setItem(tokenStorage,JSON.stringify(saved));
    else localStorage.removeItem(tokenStorage);
  } catch {}
}


const NS = 'http://www.w3.org/2000/svg';
function icon(name) {
  const svg = document.createElementNS(NS,'svg');
  svg.setAttribute('aria-hidden','true'); svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('class','icon i-' + name);
  const use = document.createElementNS(NS,'use'); use.setAttribute('href','#i-' + name);
  svg.append(use); return svg;
}

const phone = matchMedia('(max-width:767px)');
let section = location.pathname.startsWith('/clipboard') ? 'clip' : 'files';
function switchPanel(value, animate = false) {
  const old = section; section = value;
  for (const [mode, id, heading] of [['files','files','files-title'],['clip','clipboard','clip-title']]) {
    const active = mode === value, tab = $('tab-' + mode), panel = $(id);
    tab.setAttribute('aria-selected',String(active)); tab.tabIndex = active ? 0 : -1;
    panel.hidden = phone.matches && !active;
    panel.setAttribute('aria-labelledby',phone.matches ? tab.id : heading);
    if (phone.matches) panel.setAttribute('role','tabpanel'); else panel.removeAttribute('role');
    if (animate && old !== value && active && phone.matches) motion.panel?.(panel,mode === 'clip' ? 1 : -1);
  }
}
for (const id of ['files','clip']) {
  const tab=$('tab-' + id);
  tab.onclick = () => switchPanel(id,true);
  tab.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const target = e.key === 'Home' ? 'files' : e.key === 'End' ? 'clip' : id === 'files' ? 'clip' : 'files';
    switchPanel(target,true); $('tab-' + target).focus();
  };
}
const tablet = matchMedia('(min-width:768px) and (max-width:1023px)');
function arrangeDeepLink() {
  if (!location.pathname.startsWith('/clipboard')) return;
  const first=tablet.matches ? $('clipboard') : $('files');
  const second=tablet.matches ? $('files') : $('clipboard');
  if (first.nextElementSibling!==second) {
    const focused=document.activeElement;
    second.before(first);
    if (first.contains(focused)) focused.focus({preventScroll:true});
  }
}
tablet.addEventListener('change',arrangeDeepLink);
arrangeDeepLink();
phone.addEventListener('change',() => switchPanel(section));
switchPanel(section);

const folderImage = document.querySelector('.folder img');
function folderLoaded() { if (folderImage.naturalWidth) folderImage.parentElement.classList.add('ready'); }
folderImage.addEventListener('load',folderLoaded); folderLoaded();
let uploading = false, sending = false, dragDepth = 0, uploadUnknown = false;
const abbreviated = (name,count=34) => {
  const chars = [...name];
  return chars.length <= count ? name : chars.slice(0,count-12).join('') + '…' + chars.slice(-11).join('');
};
function chooseFile(value, event) {
  file = value; uploadUnknown = false; updateActions();
  $('pick').hidden = !!file; $('selected').hidden = !file;
  say('file-name', file ? abbreviated(file.name) : '');
  $('file-name').title = file?.name || '';
  say('file-caption', file ? new Intl.NumberFormat('zh-CN').format(file.size) + ' B' : '');
  say('file-status','');
  if (file) {
    if (event) motion.drop?.(drop,event);
    motion.reveal?.($('selected'));
    if (!phone.matches || section === 'files') $('replace-file').focus({preventScroll:true});
  }
}
function pick() { if (!uploading) $('file').click(); }
$('pick').onclick = pick;
$('replace-file').onclick = pick;
$('remove-file').onclick = () => { if (!uploading) { $('file').value = ''; chooseFile(null); $('pick').focus(); } };
$('file').onchange = () => { if (!uploading && $('file').files[0]) chooseFile($('file').files[0]); };
const drop = $('drop');
function fileDrag(e) { return Array.from(e.dataTransfer?.types || []).includes('Files'); }
drop.ondragenter = e => {
  if (!fileDrag(e)) return;
  e.preventDefault();
  if (!uploading) { dragDepth++; if (dragDepth === 1) { drop.classList.add('drag'); motion.hover?.(true); } }
};
drop.ondragover = e => { if (fileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = uploading ? 'none' : 'copy'; } };
drop.ondragleave = () => { if (dragDepth && --dragDepth === 0) { drop.classList.remove('drag'); motion.hover?.(false); } };
drop.ondrop = e => {
  e.preventDefault(); if (!fileDrag(e)) return;
  dragDepth=0; drop.classList.remove('drag'); motion.hover?.(false);
  if (uploading) return;
  const files=e.dataTransfer.files, entries=Array.from(e.dataTransfer.items || []).filter(item => item.kind==='file');
  if (files.length !== 1 || entries.length > 1 || entries.some(item => item.webkitGetAsEntry?.()?.isDirectory)) {
    say('file-status','请选择一个文件。','error'); return;
  }
  $('file').value = ''; chooseFile(files[0],e);
};
window.addEventListener('dragover',e => { if (fileDrag(e)) e.preventDefault(); });
window.addEventListener('drop',e => { if (fileDrag(e)) e.preventDefault(); });
drop.onpointerenter=() => { if (!file && !uploading) motion.hover?.(true); };
drop.onpointerleave=() => { if (!dragDepth) motion.hover?.(false); };

let setting = '';
const settings = {
  ttl: { title:'有效期', max:2592000, initial:'86400', custom:'自定义秒数', options:[['3600','1 小时'],['86400','24 小时'],['604800','7 天']] },
  downloads: { title:'下载次数', max:1000000, initial:'', custom:'自定义次数', options:[['','不限次数'],['1','1 次'],['5','5 次']] },
};
const settingDialog=$('setting-dialog');
function settingSummary() {
  const ttl = $('ttl').value || '86400', limit = $('downloads').value;
  say('ttl-label',settings.ttl.options.find(x => x[0] === ttl)?.[1] || ttl+' 秒');
  say('limit-label',limit ? limit+' 次' : phone.matches ? '不限' : '不限次数');
  say('password-label',$('password').value ? '已设密码' : phone.matches ? '密码' : '设置密码');
  for(const [button,label,name] of [['ttl-open','ttl-label','有效期'],['limit-open','limit-label','下载次数'],['password-open','password-label','分享密码']]){
    $(button).setAttribute('aria-label',$(label).textContent+'，'+name);
  }
}
phone.addEventListener('change',settingSummary);
function openSetting(name) {
  if (uploading) return;
  setting=name; const password = name === 'password';
  say('setting-title',password ? '设置密码' : settings[name].title);
  $('setting-options').hidden=password; $('password-field').hidden=!password;
  $('custom-field').hidden=true; $('custom-value').required=false;
  $('reset-password').hidden=!password;
  if (password) {
    $('secret-draft').value=$('password').value; $('secret-draft').type='password'; $('show-password').checked=false;
  } else {
    const config=settings[name], current=$(name).value || config.initial;
    const rows=[...config.options,['custom',config.custom]];
    const selected=rows.some(x=>x[0]===current) ? current : 'custom';
    $('setting-options').replaceChildren(...rows.map(([value,label]) => {
      const row=document.createElement('label'), radio=document.createElement('input');
      radio.type='radio'; radio.name='preset'; radio.value=value; radio.checked=value===selected;
      row.append(radio,label); return row;
    }));
    $('custom-value').value=selected==='custom'?current:'';
    $('custom-value').min='1'; $('custom-value').max=String(config.max);
    say('custom-label',config.custom);
    toggleCustom();
  }
  settingDialog.showModal(); motion.dialog?.(settingDialog);
  (password ? $('secret-draft') : $('setting-options').querySelector(':checked')).focus();
}
function toggleCustom() {
  const custom=$('setting-options').querySelector(':checked')?.value === 'custom';
  $('custom-field').hidden=!custom; $('custom-value').required=custom;
}
$('setting-options').onchange=() => { toggleCustom(); if (!$('custom-field').hidden) $('custom-value').focus(); };
$('ttl-open').onclick=()=>openSetting('ttl');
$('limit-open').onclick=()=>openSetting('downloads');
$('password-open').onclick=()=>openSetting('password');
$('setting-close').onclick=()=>settingDialog.close();
settingDialog.addEventListener('close',()=> { $('secret-draft').value=''; });
$('show-password').onchange=e=> { $('secret-draft').type=e.target.checked?'text':'password'; };
$('reset-password').onclick=()=> { $('password').value=''; settingSummary(); settingDialog.close(); };
$('setting-form').onsubmit=e=>{
  e.preventDefault();
  if (setting==='password') $('password').value=$('secret-draft').value;
  else {
    const choice=$('setting-options').querySelector(':checked').value;
    $(setting).value=choice==='custom'?String($('custom-value').valueAsNumber):choice;
  }
  settingSummary(); settingDialog.close();
};
settingSummary();

function uploadBusy(value) {
  uploading = value;
  for (const id of ['upload','pick','replace-file','remove-file','ttl-open','limit-open','password-open']) $(id).disabled=value;
  $('upload').setAttribute('aria-busy',String(value));
  updateActions();
}
$('uploadForm').onsubmit=async e=>{
  e.preventDefault();
  if (uploading) return;
  if (!file) { pick(); return; }
  if (!keys.admin) { credentials('admin'); return; }
  if (uploadUnknown && !confirm('上次结果不明，重新提交可能创建第二条链接。继续吗？')) return;
  const epoch=session, key=keys.admin;
  const data=new FormData(); data.append('file',file); data.append('ttlSeconds',$('ttl').value || '86400');
  for (const [id,name] of [['downloads','maxDownloads'],['password','password']]) {
    if ($(id).value) data.append(name,$(id).value);
  }
  uploadBusy(true); say('file-status','');
  try {
    const result=await call('/api/upload',key,{method:'POST',body:data});
    if (epoch!==session || key!==keys.admin) return;
    uploadUnknown=false;
    $('share-url').value=result.url;
    say('result-name',abbreviated(result.filename || file.name,46));
    $('result-name').title=result.filename || file.name;
    const expiration=new Date(result.expiresAt*1000);
    say('result-meta',expiration.toLocaleString('zh-CN')+' 到期 · '+(result.maxDownloads ? result.maxDownloads+' 次' : '不限次数')+(result.passwordProtected?' · 有密码':''));
    $('uploadForm').hidden=true; $('file-result').hidden=false;
    motion.reveal?.($('file-result'));
    if (!phone.matches || section==='files') $('copy-link').focus({preventScroll:true});
  } catch (error) {
    if (epoch!==session || key!==keys.admin) return;
    if (error.status===401 || error.status===403) {
      invalidate('admin',key); say('file-status','管理令牌无效，请更新后重新提交。','error');
      if (!phone.matches || section==='files') credentials('admin');
    } else if (!error.status || error.status>=500) {
      uploadUnknown=true; say('file-status','上传结果未确认。不要连续重试，以免创建重复链接。','error');
    } else say('file-status',message(error),'error');
  } finally { uploadBusy(false); }
};
$('again').onclick=()=>{
  $('uploadForm').reset(); for (const id of ['ttl','downloads','password']) $(id).value='';
  chooseFile(null); settingSummary();
  $('share-url').value=''; $('file-result').hidden=true; $('uploadForm').hidden=false; $('pick').focus();
};
function copyFallback(input) {
  if (input) { input.focus(); input.select(); }
}
$('copy-link').onclick=async()=>{
  const epoch=session, input=$('share-url');
  try { await navigator.clipboard.writeText(input.value); if (epoch===session) flash($('copy-link'),'已复制','复制链接'); }
  catch { if (epoch===session) { copyFallback(input); say('file-status','链接已选中，请手动复制。'); } }
};

const feedbackTimers=new WeakMap();
function flash(el, done, original) {
  clearTimeout(feedbackTimers.get(el));
  el.textContent=done;
  feedbackTimers.set(el,setTimeout(()=>{el.textContent=original;},1000));
}
let sendFeedback=0;
function updateHistoryControls() {
  for (const id of ['refresh','show-search']) $(id).hidden=!keys.read;
  $('unlock').hidden=!!keys.read;
}
function updateActions() {
  const upload=$('upload');
  upload.querySelector('span').textContent=uploading?'上传中':!file?'选择文件':!keys.admin?'输入管理令牌':'创建分享链接';
  updateBytes();
}
function updateBytes() {
  const size=encoder.encode($('draft').value).length;
  const delta=16384-size;
  say('bytes',delta<0?'超出 '+(-delta)+' B':'剩余 '+delta+' B');
  $('bytes').hidden=delta>=1024;
  $('bytes').classList.toggle('over',delta<0);
  const button=$('send');
  button.disabled=sending || delta<0 || (!$('draft').value.trim() && !!keys.write);
  if (!sending && button.querySelector('span').textContent!=='已同步') button.querySelector('span').textContent=keys.write?'同步':'输入上传令牌';
}
$('draft').oninput=()=>{ if($('send-status').dataset.tone==='success') say('send-status',''); updateBytes(); };
$('draft').onkeydown=e=>{
  if (e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && e.keyCode!==229) {
    e.preventDefault(); if (!$('send').disabled) $('compose').requestSubmit();
  }
};
$('paste').onclick=async()=>{
  const epoch=session, area=$('draft'), original=area.value, start=area.selectionStart,end=area.selectionEnd;
  try {
    const value=await navigator.clipboard.readText();
    if (epoch!==session || area.value!==original) return;
    if (!value) { say('send-status','剪贴板里没有文字。'); return; }
    area.setRangeText(value,start,end,'end'); updateBytes(); say('send-status','');
  } catch {
    if (epoch===session) say('send-status',matchMedia('(pointer:coarse)').matches?'请长按输入框粘贴。':navigator.platform.includes('Mac')?'请使用 ⌘V 粘贴。':'请使用 Ctrl+V 粘贴。');
  }
  if (epoch===session && (!phone.matches || section==='clip')) area.focus();
};
$('compose').onsubmit=async e=>{
  e.preventDefault();
  const area=$('draft'), value=area.value;
  if (sending || encoder.encode(value).length>16384) return;
  if (!keys.write) { credentials('write'); return; }
  if (!value.trim()) return;
  const epoch=session,key=keys.write,button=$('send'),label=button.querySelector('span');
  clearTimeout(sendFeedback); button.querySelector('svg').replaceWith(icon('send'));
  sending=true; updateBytes(); button.setAttribute('aria-busy','true'); label.textContent='同步中'; say('send-status','');
  try {
    await call(endpoint,key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:value})});
    if (epoch!==session || key!==keys.write) return;
    if (area.value===value) area.value='';
    say('send-status','已同步。','success'); label.textContent='已同步';
    const plane=button.querySelector('svg');
    const showCheck=()=>{ if (label.textContent==='已同步' && plane.isConnected) plane.replaceWith(icon('check')); };
    if (!motion.sent?.(button,showCheck)) showCheck();
    sendFeedback=setTimeout(()=>{label.textContent='同步'; button.querySelector('svg').replaceWith(icon('send'));},1200);
    if (keys.read) void loadHistory('arrival').then(result=>{
      if (result===false && epoch===session) say('send-status','已同步，刷新记录失败。请只刷新历史。','error');
    });
  } catch (error) {
    if (epoch===session && key===keys.write) {
      if (error.status===401) {
        invalidate('write',key); say('send-status','上传令牌无效，请更新后重新同步。','error');
        if (!phone.matches || section==='clip') credentials('write');
      } else say('send-status',message(error),'error');
    }
  } finally {
    sending=false; updateBytes(); button.setAttribute('aria-busy','false');
    if (label.textContent==='同步中') label.textContent=keys.write?'同步':'输入上传令牌';
  }
};
updateBytes();

const records = new Map();
const recordDialog=$('record-dialog');
let currentRecord, searchTimer, activeRequest;
function displayRecord(item, opener, fallback = false, deleting = false) {
  currentRecord={item,opener};
  say('record-title',deleting?'删除记录？':'查看全文');
  const date=new Date(item.created_at);
  say('record-meta',deleting?'这条记录会从所有设备的共享历史中删除。':date.toLocaleString('zh-CN'));
  say('record-body',deleting?abbreviated(item.content,110):item.content);
  say('record-status',fallback?'已选中原文，请按 Ctrl+C / ⌘C 或长按复制。':'');
  $('record-copy').hidden=deleting;
  $('record-delete').hidden=false;
  $('record-delete').textContent=deleting?'确认删除':'删除';
  $('record-delete').dataset.confirm=String(deleting);
  if (!recordDialog.open) { recordDialog.showModal(); motion.dialog?.(recordDialog); }
  if (fallback) {
    $('record-body').focus({preventScroll:true});
    const range=document.createRange(); range.selectNodeContents($('record-body'));
    const selection=getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
  } else if (deleting) $('record-close').focus();
}
$('record-close').onclick=()=>recordDialog.close();
recordDialog.addEventListener('close',()=>{
  const entry=currentRecord;
  currentRecord=null;
  say('record-body','');say('record-status','');say('record-meta','');
  if (entry?.opener?.isConnected) entry.opener.focus({preventScroll:true});
});
$('record-copy').onclick=async()=>{
  if (!currentRecord) return;
  const {item,opener}=currentRecord, epoch=session;
  try {
    await navigator.clipboard.writeText(item.content);
    if (currentRecord?.item.id===item.id && epoch===session) flash($('record-copy'),'已复制','复制');
  } catch {
    if (currentRecord?.item.id===item.id && epoch===session) displayRecord(item,opener,true);
  }
};
$('record-delete').onclick=async()=>{
  if (!currentRecord) return;
  const {item,opener}=currentRecord, key=keys.read, epoch=session;
  if ($('record-delete').dataset.confirm!=='true') { displayRecord(item,opener,false,true); return; }
  const button=$('record-delete'); if (button.disabled || !key) return;
  button.disabled=true;
  try {
    await call(endpoint+'/'+item.id,key,{method:'DELETE'});
    if (epoch!==session || key!==keys.read) return;
    readEpoch++;activeRequest?.abort();activeRequest=null;
    $('refresh').classList.remove('spinning');$('refresh').removeAttribute('aria-busy');$('items').removeAttribute('aria-busy');$('more').disabled=false;
    const row=records.get(item.id);
    const focus=row?.nextElementSibling?.querySelector('.preview') || row?.previousElementSibling?.querySelector('.preview') || $('history-title');
    if (currentRecord?.item.id===item.id) { currentRecord.opener=null; recordDialog.close(); }
    if (row) {
      records.delete(item.id);
      motion.remove?.(row) || row.remove();
    }
    (focus.hidden ? $('q') : focus).focus({preventScroll:true});
    say('history-status',records.size?'':query?'近 7 天没有匹配的记录':'近 7 天暂无记录');
  } catch(error) {
    if (epoch===session && currentRecord?.item.id===item.id) say('record-status',message(error),'error');
  } finally {button.disabled=false;}
};

const menu=document.createElement('div');
menu.className='record-menu';menu.setAttribute('popover','manual'); if (typeof menu.showPopover!=='function') menu.hidden=true; document.body.append(menu);
const menuView=document.createElement('button'), menuDelete=document.createElement('button');
for (const b of [menuView,menuDelete]) b.type='button';
menuView.textContent='查看全文';menuDelete.textContent='删除';menu.append(menuView,menuDelete);
let openMenu;
function closeMenu(refocus=false) {
  const opener=openMenu?.opener;
  if (typeof menu.hidePopover==='function') { if (menu.matches(':popover-open')) menu.hidePopover(); } else menu.hidden=true;
  opener?.setAttribute('aria-expanded','false');openMenu=null;
  if (refocus && opener?.isConnected) opener.focus();
}
function showMenu(item,opener) {
  if (openMenu?.opener===opener) {closeMenu(true);return;}
  closeMenu();openMenu={item,opener};
  if (typeof menu.showPopover==='function') menu.showPopover(); else { menu.hidden=false; menu.classList.add('fallback-menu'); }
  placeMenu(opener);
  opener.setAttribute('aria-expanded','true');menuView.focus();
}
function placeMenu(opener) {
  const rect=opener.getBoundingClientRect(), width=menu.offsetWidth,height=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.right-width))+'px';
  menu.style.top=(rect.bottom+height+8<innerHeight?rect.bottom+3:Math.max(8,rect.top-height-3))+'px';
}
for (const [button,deleting] of [[menuView,false],[menuDelete,true]]) button.onclick=()=>{
  if (!openMenu) return;
  const {item,opener}=openMenu;closeMenu(true);displayRecord(item,opener,false,deleting);
};
document.addEventListener('pointerdown',e=>{if(openMenu && !menu.contains(e.target) && !openMenu.opener.contains(e.target))closeMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openMenu){e.preventDefault();closeMenu(true);}});
window.addEventListener('resize',()=>closeMenu());
window.addEventListener('scroll',()=>{
  if (!openMenu) return;
  const {opener}=openMenu, bounds=opener.getBoundingClientRect(), clip=scroll.getBoundingClientRect();
  if (bounds.bottom<=Math.max(0,clip.top) || bounds.top>=Math.min(innerHeight,clip.bottom)) closeMenu();
  else placeMenu(opener);
},true);

function makeRow(item) {
  const li=document.createElement('li'); li.dataset.id=String(item.id);li.dataset.flipId='clip-'+item.id;
  const date=new Date(item.created_at),time=document.createElement('time');
  time.dateTime=date.toISOString();time.title=date.toLocaleString('zh-CN');
  const pad=n=>String(n).padStart(2,'0');
  time.textContent=date.toDateString()===new Date().toDateString()?pad(date.getHours())+':'+pad(date.getMinutes()):pad(date.getMonth()+1)+'/'+pad(date.getDate());
  const preview=document.createElement('button');preview.type='button';preview.className='preview';
  const first=item.content.split(/\r?\n/,1)[0];
  preview.textContent=(first.trim()?first:'（空行）')+(item.content.includes('\n')?' …':'');
  preview.setAttribute('aria-label','查看全文：'+abbreviated(preview.textContent,50));preview.onclick=()=>displayRecord(item,preview);
  const copy=document.createElement('button');copy.type='button';copy.className='icon-btn item-copy';copy.title='复制';copy.setAttribute('aria-label','复制');
  copy.replaceChildren(icon('copy'));
  copy.onclick=async()=>{
    const epoch=session,key=keys.read;
    if (!key)return;
    try {
      await navigator.clipboard.writeText(item.content);
      if(epoch!==session || key!==keys.read || !copy.isConnected)return;
      clearTimeout(feedbackTimers.get(copy));copy.replaceChildren(icon('check'));
      copy.setAttribute('aria-label','已复制'); motion.tick?.(copy);
      feedbackTimers.set(copy,setTimeout(()=>{copy.replaceChildren(icon('copy'));copy.setAttribute('aria-label','复制');},1000));
    } catch {if(epoch===session && key===keys.read && copy.isConnected)displayRecord(item,copy,true);}
  };
  const more=document.createElement('button');more.type='button';more.className='icon-btn item-menu';
  more.title='更多操作';more.setAttribute('aria-label','更多操作');more.setAttribute('aria-expanded','false');
  more.append(icon('more'));more.onclick=()=>showMenu(item,more);
  li.append(preview,time,copy,more);return li;
}
const scroll = $('history-scroll');
function renderHistory(items, append, animateNew) {
  closeMenu();
  const list=$('items'), old=new Map(records);
  const scrolled=scroll.scrollTop>3;
  const offset=scroll.getBoundingClientRect().top;
  const anchor=scrolled&&[...list.children].find(el=>el.getBoundingClientRect().bottom>offset);
  const anchorBefore=anchor?anchor.getBoundingClientRect().top:0;
  const visible=[...list.children].filter(x=>{const r=x.getBoundingClientRect();return r.bottom>offset&&r.top<offset+scroll.clientHeight;});
  const state=animateNew&&!scrolled?motion.capture?.(visible):null;
  const fragment=document.createDocumentFragment(), added=[];
  if (!append) records.clear();
  const keep=new Set(items.map(item=>item.id));
  if(!append)for(const [id,node] of old)if(!keep.has(id))node.remove();
  let cursor=append?null:list.firstElementChild;
  for(const item of items){
    if(records.has(item.id))continue;
    const row=old.get(item.id) || makeRow(item);
    if(!old.has(item.id))added.push(row);
    records.set(item.id,row);
    if(append)fragment.append(row);
    else if(row===cursor)cursor=cursor.nextElementSibling;
    else list.insertBefore(row,cursor);
  }
  if(append)list.append(fragment);
  if(anchor?.isConnected)scroll.scrollTop+=anchor.getBoundingClientRect().top-anchorBefore;
  if(state)motion.reflow?.(state);
  if(animateNew&&!scrolled)motion.arrive?.(added.slice(0,3));
}
async function loadHistory(mode='refresh') {
  if(!keys.read)return;
  const append=mode==='more', cursor=append?next:null;
  const epoch=++readEpoch,key=keys.read,term=query;
  activeRequest?.abort();
  if (!historyReady) say('history-status','正在读取历史…');
  const controller=new AbortController();activeRequest=controller;
  const params=new URLSearchParams();
  if(cursor)params.set('before',cursor);
  $('refresh').classList.add('spinning');$('refresh').setAttribute('aria-busy','true');$('more').disabled=true;
  $('items').setAttribute('aria-busy','true');
  try {
    const data=await call(endpoint+'?'+params,key,{signal:controller.signal,headers:{'X-Clip-Search':encodeURIComponent(term)}});
    if(epoch!==readEpoch || key!==keys.read)return;
    renderHistory(data.items,append,historyReady&&mode!=='search'&&!append);
    next=data.next;
    if(!append&&mode==='search')scroll.scrollTop=0;
    $('more').hidden=!next;historyReady=true;$('unlock').hidden=true;
    say('history-status',records.size?'':term?'近 7 天没有匹配的记录':'近 7 天暂无记录');
    return true;
  } catch(error) {
    if(epoch!==readEpoch || key!==keys.read)return;
    if(error.status===401||error.status===503){clearHistory();if(error.status===401)invalidate('read',key);}
    say('history-status',error.status===401?'查看令牌无效，请更新。':message(error),'error');
    return false;
  } finally {
    if(epoch===readEpoch){activeRequest=null;$('refresh').classList.remove('spinning');$('refresh').removeAttribute('aria-busy');$('items').removeAttribute('aria-busy');$('more').disabled=false;}
  }
}
function searchNow(){clearTimeout(searchTimer);if(!keys.read)return;query=$('q').value;void loadHistory('search');}
function closeSearch(reload=true){
  clearTimeout(searchTimer);$('search').hidden=true;$('history-title').hidden=false;
  const hadQuery=query;query='';$('q').value='';
  if(reload&&hadQuery)void loadHistory('search');
}
$('show-search').onclick=()=>{
  if(!keys.read){credentials('read');return;}
  if(!$('search').hidden){closeSearch();return;}
  $('history-title').hidden=true;$('search').hidden=false;$('q').focus();motion.reveal?.($('search'));
};
$('search-close').onclick=()=>{closeSearch();$('show-search').focus();};
$('q').oninput=e=>{if(e.isComposing)return;clearTimeout(searchTimer);++readEpoch;activeRequest?.abort();searchTimer=setTimeout(searchNow,250);};
$('q').oncompositionend=()=>{clearTimeout(searchTimer);++readEpoch;activeRequest?.abort();searchTimer=setTimeout(searchNow,250);};
$('search').onsubmit=e=>{e.preventDefault();searchNow();};
$('search').onkeydown=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();closeSearch();$('show-search').focus();}};
$('unlock').onclick=()=>credentials('read');
$('refresh').onclick=()=>{clearTimeout(searchTimer);if(keys.read){query=$('q').value;void loadHistory();}else credentials('read');};
$('more').onclick=()=>{if(next)void loadHistory('more');};

if (keys.read) void loadHistory();
updateActions(); updateHistoryControls();
