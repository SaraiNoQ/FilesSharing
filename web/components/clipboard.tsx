'use client';
import { useEffect, useRef, useState, useCallback, type FormEvent } from 'react';
import { api, reason, RequestError, type Clip, type CredentialActions } from './api';
import { Button, GlassInput, Icon, Modal, Notice } from './shared';

const endpoint='/api/clipboard/clips';
const encoder=new TextEncoder();
const LIMIT=16384;
const timeFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
type Detail={clip:Clip;mode:'view'|'delete'|'copy'};
function ClipDetail({detail,close,confirm,copy,busy,error}: {detail:Detail;close:()=>void;confirm:()=>void;copy:()=>void;busy:boolean;error:string}){
  const body=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(detail.mode==='copy'){body.current?.focus();body.current?.select();}},[detail.mode]);
  return <Modal variant="record" title={detail.mode==='delete'?'删除记录？':'剪贴板记录'} close={close} footer={
    detail.mode==='delete'?<>
      <Button className="quiet" type="button" onClick={close}>取消</Button>
      <Button className="danger" type="button" disabled={busy} onClick={confirm}>{busy?'删除中…':'确认删除'}</Button>
    </>:<Button className="primary" type="button" onClick={copy}><Icon name="copy"/>复制</Button>
  }>
    {detail.mode==='delete'?<p className="muted">这条记录会从所有设备的历史中删除。</p>:null}
    <textarea className="record-text" ref={body} readOnly value={detail.clip.content} aria-label="记录全文" rows={Math.min(9, Math.max(3, detail.clip.content.split(/\r?\n/).length+1))} wrap="soft"/>
    {detail.mode==='copy'&&<p className="muted">文字已选中，请手动复制。</p>}
    <Notice error>{error}</Notice>
  </Modal>;
}

export function ClipPanel({keys,openKey,invalidate}:CredentialActions){
  const [draft,setDraft]=useState('');
  const draftRef=useRef<HTMLTextAreaElement>(null);
  const formRef=useRef<HTMLFormElement>(null);
  const [sendBusy,setSendBusy]=useState(false);
  const sendClick=useRef(false);
  const [sendText,setSendText]=useState('');
  const [sendError,setSendError]=useState(false);
  const [items,setItems]=useState<Clip[]>([]);
  const [query,setQuery]=useState('');
  const [term,setTerm]=useState('');
  const [next,setNext]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [detail,setDetail]=useState<Detail>();
  const [deleteBusy,setDeleteBusy]=useState(false);
  const [deleteError,setDeleteError]=useState('');
  const deleteLock=useRef(false);
  const [copied,setCopied]=useState<number>();
  const copiedTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const readTask=useRef<AbortController|null>(null);
  const activeKey=useRef(keys.read);
  useEffect(()=>{activeKey.current=keys.read;},[keys.read]);

  async function write(){
    if(!keys.write){openKey('write');return;}
    if(sendClick.current||!draft.trim()||encoder.encode(draft).length>LIMIT)return;
    sendClick.current=true;setSendBusy(true);setSendText('');setSendError(false);
    try{
      await api(endpoint,keys.write,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:draft})});
      setDraft(current=>current===draft?'':current);setSendText('已同步。');
      if(activeKey.current)void load();
    }catch(e){
      setSendError(true);setSendText(reason(e));
      if(e instanceof RequestError&&e.status===401){invalidate('write',keys.write);openKey('write');}
    }finally{sendClick.current=false;setSendBusy(false);}
  }
  async function paste(){
    const field=draftRef.current;
    const initial=field?.value;
    try{
      const value=await navigator.clipboard.readText();
      if(!field||field.value!==initial)return;
      if(!value){setSendText('剪贴板里没有文本。');return;}
      const a=field.selectionStart,b=field.selectionEnd;
      setDraft(current=>current.slice(0,a)+value+current.slice(b));
      field.focus();
      requestAnimationFrame(()=>field.setSelectionRange(a+value.length,a+value.length));
      setSendText('');
    }catch{field?.focus();setSendError(false);setSendText('请在输入框内手动粘贴。');}
  }
  const load=useCallback(async (cursor?:number)=>{
    if(!keys.read)return;
    readTask.current?.abort();
    const signaler=new AbortController();readTask.current=signaler;
    setBusy(true);setError('');
    try{
      const data=await api<{items:Clip[];next:number|null}>(endpoint+(cursor?'?before='+cursor:''),keys.read,{
        signal:signaler.signal,headers:{'X-Clip-Search':encodeURIComponent(term)}
      });
      if(signaler.signal.aborted)return;
      setItems(old=>cursor?[...new Map([...old,...data.items].map(item=>[item.id,item])).values()]:data.items);
      setNext(data.next);setLoaded(true);
    }catch(e){
      if(!signaler.signal.aborted){
        setError(reason(e));
        if(e instanceof RequestError&&e.status===401)invalidate('read',keys.read);
      }
    }finally{if(!signaler.signal.aborted){setBusy(false);readTask.current=null;}}
  },[keys.read,term,invalidate]);
  useEffect(()=>{
    if(!keys.read){setItems([]);setNext(null);setLoaded(false);setDetail(undefined);setBusy(false);}
    else void load();
    return ()=>readTask.current?.abort();
  },[load,keys.read]);
  useEffect(()=>{setItems([]);setNext(null);setDetail(undefined);},[keys.read]);
  useEffect(()=>{
    const id=setTimeout(()=>setTerm(query),250);return ()=>clearTimeout(id);
  },[query]);
  useEffect(()=>()=>clearTimeout(copiedTimer.current),[]);
  async function copy(clip:Clip){
    try {await navigator.clipboard.writeText(clip.content);setCopied(clip.id);if(detail)setDetail(undefined);
      clearTimeout(copiedTimer.current);copiedTimer.current=setTimeout(()=>setCopied(undefined),1600);
    }catch{if(activeKey.current)setDetail({clip,mode:'copy'});}
  }
  async function remove(){
    if(!detail||deleteLock.current)return;
    deleteLock.current=true;
    const {clip}=detail;
    setDeleteBusy(true);setDeleteError('');
    try{
      await api(endpoint+'/'+clip.id,keys.read,{method:'DELETE'});
      setItems(old=>old.filter(item=>item.id!==clip.id));setDetail(undefined);
    }catch(e){setDeleteError(reason(e));}
    finally{deleteLock.current=false;setDeleteBusy(false);}
  }
  const bytes=encoder.encode(draft).length;
  function submit(e:FormEvent){e.preventDefault();void write();}
  return <section id="clip" className="column clip" aria-labelledby="clip-title">
    <h1 id="clip-title">剪贴板</h1>
    <form ref={formRef} className="editor" id="compose" onSubmit={submit}>
      <textarea ref={draftRef} value={draft} onChange={e=>{setDraft(e.target.value);setSendText('');}}
        onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing){e.preventDefault();formRef.current?.requestSubmit();}}}
        placeholder="输入或粘贴文本…" aria-label="剪贴板文本"/>
      <div className="editor-bar"><Button className="quiet" type="button" onClick={paste}>粘贴</Button>
        {bytes>LIMIT-1024&&<span className="bytes" data-over={bytes>LIMIT}>{bytes>LIMIT?'超出 '+(bytes-LIMIT)+' B':'剩余 '+(LIMIT-bytes)+' B'}</span>}
        <Button type="submit" className="primary" disabled={sendBusy||!!keys.write&&(!draft.trim()||bytes>LIMIT)} aria-busy={sendBusy}>
          <Icon name={keys.write?'send':'key'}/>{sendBusy?'同步中…':keys.write?'同步':'输入上传令牌'}</Button>
      </div>
    </form>
    <Notice error={sendError}>{sendText}</Notice>
    <div className="history-head"><h2>最近同步</h2>
      {keys.read&&<Button type="button" className="icon-button" aria-label="刷新历史" disabled={busy} onClick={()=>void load()}><Icon name="refresh"/></Button>}
    </div>
    {!keys.read?<><Button type="button" className="quiet unlock" onClick={()=>openKey('read')}><Icon name="key"/>解锁历史</Button><Notice error>{error}</Notice></>:<>
      <GlassInput className="search w-full site-input" size="lg" start={<Icon name="search"/>} type="search" aria-label="搜索历史" placeholder="搜索历史" clearable={false} maxLength={120} value={query} onValueChange={setQuery} shake={false}/>
      <Notice error={!!error}>{error||(!loaded&&busy?'正在读取历史…':loaded&&!items.length?(term?'近 7 天没有匹配的记录':'近 7 天暂无记录'):'')}</Notice>
      {items.length>0&&<ul className="records" tabIndex={0} aria-label="同步记录" aria-busy={busy}>
        {items.map(clip=><li key={clip.id}>
          <Button type="button" className="preview" onClick={()=>{setDeleteError('');setDetail({clip,mode:'view'});}}><span className="record-preview-text">{clip.content}</span></Button>
          <time dateTime={new Date(clip.created_at).toISOString()}>{timeFormat.format(clip.created_at)}</time>
          <Button type="button" className="icon-button" aria-label={copied===clip.id?'已复制':'复制'} onClick={()=>void copy(clip)}><Icon name={copied===clip.id?'check':'copy'}/></Button>
          <Button type="button" className="icon-button" aria-label="删除记录" onClick={()=>{setDeleteError('');setDetail({clip,mode:'delete'});}}><Icon name="close"/></Button>
        </li>)}
      </ul>}
      {next!==null&&<Button type="button" className="quiet" disabled={busy} onClick={()=>void load(next)}>加载更多</Button>}
    </>}
    {detail&&keys.read&&<ClipDetail detail={detail} close={()=>setDetail(undefined)} confirm={()=>void remove()} copy={()=>void copy(detail.clip)} busy={deleteBusy} error={deleteError}/>}
  </section>;
}
