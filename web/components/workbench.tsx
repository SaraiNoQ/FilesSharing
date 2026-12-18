'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { GlassTabs } from './liquid-glass/glass-tabs';
import { browserKeys, emptyKeys, hex, roles, saveBrowserKeys, tokenStorage, type Keys, type Role } from './api';
import { Button, GlassCard, GlassInput, Icon, Modal, Notice } from './shared';
import { FileShare } from './files';
import { ClipPanel } from './clipboard';

type Panel='files'|'clip';
type CredentialView={role:Role|'all';onSave?:(key:string)=>void};
const labels={admin:'文件分享管理令牌',read:'剪贴板查看令牌',write:'剪贴板上传令牌'};
const title={admin:'输入管理令牌',read:'解锁剪贴板历史',write:'输入上传令牌',all:'管理令牌'};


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
    const persisted=save(values);
    if(view.role!=='all'&&view.onSave){close();view.onSave(values[view.role]);}
    else if(persisted)close();
    else setError('浏览器没有允许永久保存。当前标签页仍可使用。');
  }
  return <Modal variant="credential" title={title[view.role]} close={close} footer={<>
      {view.role==='all'&&<Button className="quiet" type="button" onClick={()=>{if(save(emptyKeys()))close();else setError('请在浏览器设置中清除此站点数据。');}}>清除全部令牌</Button>}
      <Button className="primary" type="submit" form="credential-form">{view.onSave?'保存并上传':'保存令牌'}</Button>
    </>}>
    <form className="credential-form" id="credential-form" autoComplete="off" onSubmit={submit}>
      {shown.map((role,i)=><label key={role}>{labels[role]}<GlassInput className="w-full site-input" size="lg" clearable={false} shake={false} autoFocus={i===0} type={visible?'text':'password'} name={role} autoComplete="off" spellCheck={false} placeholder={keys[role]?'已保存，留空保留':'由站点部署者提供'}/></label>)}
      {view.role==='all'&&<p className="muted">只保存在此浏览器。共用设备用完后请清除。</p>}
      <label className="check"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>显示输入</label>
      <Notice error>{error}</Notice>
    </form>
  </Modal>;
}

export function Workbench({initial}:{initial:Panel}){
  const [panel,setPanel]=useState(initial);
  const [keys,setKeys]=useState(emptyKeys);
  const [view,setView]=useState<CredentialView>();
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    const sync=()=>setKeys(browserKeys());
    sync();setReady(true);
    const other=(event:StorageEvent)=>{if(!event.key||event.key===tokenStorage)sync();};
    window.addEventListener('storage',other);
    return ()=>window.removeEventListener('storage',other);
  },[]);
  const openKey=useCallback((role:Role,onSave?:(key:string)=>void)=>setView({role,onSave}),[]);
  const invalidate=useCallback((role:Role,previous:string)=>{
    const saved=browserKeys();
    if(saved[role]===previous)saveBrowserKeys({...saved,[role]:''});
    setKeys(keys=>keys[role]===previous?{...keys,[role]:''}:keys);
  },[]);
  const openAll=()=>setView({role:'all'});

  return <>
    <div className="ambient" aria-hidden="true"/>
    <header className="mast frame">
      <a className="brand" href="/"><img src="/media/mark.svg" width="40" height="40" alt=""/>FilesSharing</a>
      <div className="key-slot">
        <Button type="button" className="key-button" onClick={openAll} disabled={!ready}><Icon name="key"/>管理令牌</Button>
      </div>
    </header>
    <main className="frame" aria-label="FilesSharing 工作台">
      <GlassCard className="workspace rounded-[30px]" tint={0.83} blur={4}>
      <div className="segments"><GlassTabs size="lg" className="w-full site-tabs" options={[{value:'files',label:'文件分享'},{value:'clip',label:'剪贴板'}]} value={panel} onValueChange={setPanel} aria-label="工作区" /></div>
      <div className="columns" data-first={initial} data-panel={panel} data-ready={ready}>
        {initial==='clip'?<>
          <ClipPanel keys={keys} openKey={openKey} invalidate={invalidate}/>
          <FileShare keys={keys} openKey={openKey} invalidate={invalidate}/>
        </>:<>
          <FileShare keys={keys} openKey={openKey} invalidate={invalidate}/>
          <ClipPanel keys={keys} openKey={openKey} invalidate={invalidate}/>
        </>}
      </div>
      </GlassCard>
    </main>
    {view&&<Credentials keys={keys} view={view} close={()=>setView(undefined)} save={values=>{setKeys(values);return saveBrowserKeys(values);}}/>}
  </>;
}
