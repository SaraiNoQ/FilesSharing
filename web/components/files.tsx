'use client';
import { useEffect, useRef, useState, type FormEvent, type DragEvent } from 'react';
import { api, reason, RequestError, type CredentialActions } from './api';
import { Button, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassInput, GlassSelect, Icon, Notice } from './shared';

type Share = {url:string;filename:string;expiresAt:number;maxDownloads:number|null;passwordProtected:boolean};
const expOptions=[['86400','24 小时'],['3600','1 小时'],['604800','7 天'],['custom','自定义']];
export function FileShare({keys,openKey,invalidate}:CredentialActions){
  const [file,setFile]=useState<File>();
  const [ttl,setTTL]=useState('86400');
  const [customTTL,setCustomTTL]=useState('');
  const [limit,setLimit]=useState('');
  const [password,setPassword]=useState('');
  const [config,setConfig]=useState<'time'|'limit'|'password'>();
  const [busy,setBusy]=useState(false);
  const [drag,setDrag]=useState(false);
  const [result,setResult]=useState<Share>();
  const [notice,setNotice]=useState('');
  const [noticeError,setNoticeError]=useState(false);
  const [unknown,setUnknown]=useState(false);
  const picker=useRef<HTMLInputElement>(null);
  const lock=useRef(false);
  const link=useRef<HTMLInputElement|null>(null);
  const resultRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{link.current=resultRef.current?.querySelector('input')||null;},[result]);
  function note(message:string,error=false){setNotice(message);setNoticeError(error);}
  function select(next?:File){setFile(next);setUnknown(false);note('');}
  function drop(e:DragEvent){
    e.preventDefault();setDrag(false);
    if(lock.current)return;
    const files=e.dataTransfer.files;
    if(files.length!==1||Array.from(e.dataTransfer.items).some(item=>item.webkitGetAsEntry?.()?.isDirectory))return note('请选择一个文件。',true);
    if(picker.current)picker.current.value='';
    select(files[0]);
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(lock.current)return;
    if(!file){picker.current?.click();return;}
    if(!keys.admin){openKey('admin');return;}
    if(!file.size){note('所选文件为空，请更换文件。',true);return;}
    if(unknown&&!window.confirm('上一次上传结果未确认，重试可能创建另一条分享链接。继续？'))return;
    const form=new FormData();
    const seconds=ttl==='custom'?customTTL.trim():ttl;
    const downloads=limit.trim();
    if(!/^\d+$/.test(seconds)||Number(seconds)<1||Number(seconds)>2592000)return note('有效期须为 1 至 2592000 秒。',true);
    if(downloads&&(!/^\d+$/.test(downloads)||Number(downloads)<1||Number(downloads)>1000000))return note('下载次数须为 1 至 1000000 的整数。',true);
    form.append('file',file);form.append('ttlSeconds',seconds);
    if(downloads)form.append('maxDownloads',downloads);
    if(password)form.append('password',password);
    lock.current=true;setBusy(true);note('');
    try {setResult(await api<Share>('/api/upload',keys.admin,{method:'POST',body:form}));setUnknown(false);note('链接已创建。');}
    catch(error){
      if(error instanceof RequestError&&(error.status===401||error.status===403)){
        invalidate('admin',keys.admin);note('管理令牌无效。文件仍在，更新后可重试。',true);openKey('admin');
      }else if(error instanceof RequestError&&(!error.status||error.status>=500)){
        setUnknown(true);note('上传结果未确认，请先核对后再重试。',true);
      }else note(reason(error),true);
    }finally{lock.current=false;setBusy(false);}
  }
  function reset(){
    setResult(undefined);select(undefined);setTTL('86400');setCustomTTL('');setLimit('');setPassword('');setConfig(undefined);
  }
  const ttlLabel=expOptions.find(x=>x[0]===ttl)?.[1]||'有效期';
  const secondsLabel=ttl==='custom'&&customTTL?customTTL+' 秒':ttlLabel;
  return <section id="files" className="column files" aria-labelledby="files-title">
    <h1 id="files-title">文件分享</h1>
    {result?<div className="share-result">
      <span className="result-mark"><Icon name="check"/></span>
      <strong title={result.filename}>{result.filename}</strong>
      <p className="muted">{new Date(result.expiresAt*1000).toLocaleString('zh-CN')} 到期 · {result.maxDownloads?result.maxDownloads+' 次':'不限次数'}{result.passwordProtected?' · 有密码':''}</p>
      <div ref={resultRef}><GlassInput className="w-full site-input" size="lg" clearable={false} shake={false} value={result.url} readOnly aria-label="分享链接" onFocus={e=>e.currentTarget.select()}/></div>
      <Button className="primary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(result.url);note('链接已复制。');}catch{link.current?.focus();link.current?.select();note('链接已选中，请手动复制。');}}}><Icon name="copy"/>复制链接</Button>
      <Button className="quiet" type="button" onClick={reset}>再传一个</Button>
    </div>:<form id="uploadForm" onSubmit={submit}>
      <div className="drop" data-drag={drag} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect=busy?'none':'copy';setDrag(!busy);}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false);}} onDrop={drop}>
        <input type="file" ref={picker} hidden onChange={e=>{const next=e.currentTarget.files?.[0];if(next)select(next);}}/>
        {file?<div className="selected"><Icon name="file"/><strong title={file.name}>{file.name}</strong><span className="muted">{file.size.toLocaleString('zh-CN')} B</span>
          <div className="actions"><Button type="button" disabled={busy} onClick={()=>picker.current?.click()}>替换</Button><Button type="button" disabled={busy} onClick={()=>{if(picker.current)picker.current.value='';select(undefined);}}>移除</Button></div>
        </div>:<Button asChild className="drop-button" pull={false}><button className="drop-trigger" type="button" disabled={busy} onClick={()=>picker.current?.click()}>
          <img className="folder" src="/media/folder.svg" width="200" height="150" alt=""/><strong>拖放文件或<span>点击选择</span></strong>
        </button></Button>}
      </div>
      <GlassButtonGroup className="settings rounded-[14px]" aria-label="分享设置" material="tinted" size="lg" disabled={busy}>
        <GlassButtonGroupItem type="button" onClick={()=>setConfig(config==='time'?undefined:'time')} aria-expanded={config==='time'} aria-label={secondsLabel+'，有效期'}>{secondsLabel}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem type="button" onClick={()=>setConfig(config==='limit'?undefined:'limit')} aria-expanded={config==='limit'} aria-label={(limit?limit+' 次':'不限')+'，下载次数'}>{limit?limit+' 次':'不限次数'}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem type="button" onClick={()=>setConfig(config==='password'?undefined:'password')} aria-expanded={config==='password'}>{password?'已设密码':'设置密码'}</GlassButtonGroupItem>
      </GlassButtonGroup>
      {config==='time'&&<div className="setting-field"><label>有效期
        <GlassSelect label="有效期" value={ttl} disabled={busy} onValueChange={value=>{if(value)setTTL(value);}} options={expOptions.map(([value,label])=>({value,label}))} className="w-full"/>
      </label>{ttl==='custom'&&<label>有效期（秒）<GlassInput className="w-full site-input" size="lg" clearable={false} shake={false} type="number" min="1" max="2592000" step="1" inputMode="numeric" value={customTTL} disabled={busy} onValueChange={setCustomTTL} required/></label>}</div>}
      {config==='limit'&&<div className="setting-field"><label>下载次数<GlassInput className="w-full site-input" size="lg" clearable={false} shake={false} type="number" min="1" max="1000000" step="1" value={limit} placeholder="留空为不限" disabled={busy} onValueChange={setLimit}/></label></div>}
      {config==='password'&&<div className="setting-field"><label>分享密码<GlassInput className="w-full site-input" size="lg" clearable={false} shake={false} type="password" value={password} autoComplete="new-password" disabled={busy} onValueChange={setPassword}/></label></div>}
      <Button type="submit" className="primary full" aria-busy={busy} disabled={busy}><Icon name="upload"/>{busy?'上传中…':!file?'选择文件':!keys.admin?'输入管理令牌':'创建分享链接'}</Button>
    </form>}
    <Notice error={noticeError}>{notice}</Notice>
  </section>;
}
