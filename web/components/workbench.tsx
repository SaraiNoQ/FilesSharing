'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { lazy, Suspense } from 'react';
import { browserKeys, emptyKeys, hex, roles, saveBrowserKeys, tokenStorage, type Keys, type Role } from './api';
import { Icon, Modal, Notice } from './shared';
import { FileShare } from './files';
import { ClipPanel } from './clipboard';

type Panel='files'|'clip';
type CredentialView={role:Role|'all'};
const labels={admin:'文件分享管理令牌',read:'剪贴板查看令牌',write:'剪贴板上传令牌'};
const title={admin:'输入管理令牌',read:'解锁剪贴板历史',write:'输入上传令牌',all:'管理令牌'};
const GlassEnhancement=lazy(()=>import('./glass-control'));

function Credentials({keys,view,close,save}: {keys:Keys; view:CredentialView; close:()=>void; save:(keys:Keys)=>boolean}) {
  const [visible,setVisible]=useState(false);
  const [error,setError]=useState('');
  const shown=view.role==='all'?roles:[view.role];
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const values={...keys};
    for(const role of shown) values[role]=String(form.get(role)||'').trim()||keys[role];
    if(view.role!=='all'&&!values[view.role])return setError('请先填写所需令牌。');
    if([values.read,values.write].some(k=>k&&!hex.test(k)))return setError('剪贴板令牌应为 64 位小写十六进制。');
    const entered=Object.values(values).filter(Boolean);
    if(new Set(entered).size!==entered.length)return setError('三种令牌不能复用。');
    if(save(values))close();
    else setError('浏览器没有允许永久保存。当前标签页仍可使用。');
  }
  return <Modal title={title[view.role]} close={close}>
    <form className="credential-form" onSubmit={submit}>
      {shown.map((role,i)=><label key={role}>{labels[role]}<input autoFocus={i===0} type={visible?'text':'password'} name={role} autoComplete="off" spellCheck={false} placeholder={keys[role]?'已保存，留空保留':'由站点部署者提供'}/></label>)}
      {view.role==='all'&&<p className="muted">只保存在此浏览器。共用设备用完后请清除。</p>}
      <label className="check"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>显示输入</label>
      <Notice error>{error}</Notice>
      <div className="dialog-actions">
        {view.role==='all'&&<button type="button" onClick={()=>{if(save(emptyKeys()))close();else setError('请在浏览器设置中清除此站点数据。');}}>清除全部令牌</button>}
        <button className="primary" type="submit">保存令牌</button>
      </div>
    </form>
  </Modal>;
}

function useGlass(){
  const [glass,setGlass]=useState(false);
  const requested=useRef(false);
  useEffect(()=>{
    const capable=matchMedia('(min-width:1024px) and (pointer:fine) and (prefers-reduced-motion:no-preference) and (prefers-reduced-transparency:no-preference)');
    const sync=()=>setGlass(requested.current&&capable.matches);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enable=(event:Event)=>{
      if(!(event.target instanceof Element)||!event.target.closest('.key-button'))return;
      clearTimeout(timer);timer=setTimeout(()=>{requested.current=true;sync();},180);
    };
    capable.addEventListener('change',sync);
    const cancel=()=>clearTimeout(timer);
    document.addEventListener('pointerover',enable,{passive:true});
    document.addEventListener('pointerout',cancel,{passive:true});
    return ()=>{cancel();capable.removeEventListener('change',sync);document.removeEventListener('pointerover',enable);document.removeEventListener('pointerout',cancel);};
  },[]);
  return glass;
}

export function Workbench({initial}:{initial:Panel}){
  const [panel,setPanel]=useState(initial);
  const [keys,setKeys]=useState(emptyKeys);
  const [view,setView]=useState<CredentialView>();
  const [ready,setReady]=useState(false);
  const glass=useGlass();
  useEffect(()=>{
    const sync=()=>setKeys(browserKeys());
    sync();setReady(true);
    const other=(event:StorageEvent)=>{if(!event.key||event.key===tokenStorage)sync();};
    window.addEventListener('storage',other);
    return ()=>window.removeEventListener('storage',other);
  },[]);
  const openKey=useCallback((role:Role)=>setView({role}),[]);
  const invalidate=useCallback((role:Role,previous:string)=>{
    const saved=browserKeys();
    if(saved[role]===previous)saveBrowserKeys({...saved,[role]:''});
    setKeys(keys=>keys[role]===previous?{...keys,[role]:''}:keys);
  },[]);
  const openAll=()=>setView({role:'all'});
  const buttons=useRef<Record<Panel,HTMLButtonElement|null>>({files:null,clip:null});
  return <>
    <div className="ambient" aria-hidden="true"/>
    <header className="mast frame">
      <a className="brand" href="/"><img src="/media/mark.svg" width="40" height="40" alt=""/>FilesSharing</a>
      <div className="key-slot">
        {glass&&!view&&<Suspense fallback={null}><GlassEnhancement part="surface"/></Suspense>}
        <button type="button" className="key-button" data-glass-host="" onClick={openAll} disabled={!ready}>{glass&&!view&&<Suspense fallback={null}><GlassEnhancement part="button"/></Suspense>}<Icon name="key"/>管理令牌</button>
      </div>
    </header>
    <main className="frame workspace" aria-label="FilesSharing 工作台">
      <div className="segments" role="tablist" aria-label="工作区">
        {(['files','clip'] as const).map(name=><button type="button" role="tab" id={'tab-'+name} aria-controls={name} key={name} aria-selected={panel===name} tabIndex={panel===name?0:-1}
          ref={el=>{buttons.current[name]=el;}} onClick={()=>setPanel(name)}
          onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=e.key==='Home'?'files':e.key==='End'?'clip':name==='files'?'clip':'files';setPanel(target);buttons.current[target]?.focus();}}}>
          {name==='files'?'文件分享':'剪贴板'}
        </button>)}
      </div>
      <div className="columns" data-first={initial} data-panel={panel} data-ready={ready}>
        {initial==='clip'?<>
          <ClipPanel keys={keys} openKey={openKey} invalidate={invalidate}/>
          <FileShare keys={keys} openKey={openKey} invalidate={invalidate}/>
        </>:<>
          <FileShare keys={keys} openKey={openKey} invalidate={invalidate}/>
          <ClipPanel keys={keys} openKey={openKey} invalidate={invalidate}/>
        </>}
      </div>
    </main>
    {view&&<Credentials keys={keys} view={view} close={()=>setView(undefined)} save={values=>{setKeys(values);return saveBrowserKeys(values);}}/>}
  </>;
}
