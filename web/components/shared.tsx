'use client';

import { useEffect, useRef, type ReactNode } from 'react';

const paths = {
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  send: 'm22 2-7 20-4-9-9-4 20-7ZM11 13 22 2',
  key: 'M16 3a5 5 0 0 0-4.5 7L3 18.5V22h3l2-2h2v-2l4-4a5 5 0 1 0 2-11Z',
  copy: 'M8 8h12v13H8zM16 5V3H3v13h2',
  refresh: 'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5m-4 6a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12 4 4L19 6',
  file: 'M6 3h8l4 4v14H6V3Zm8 0v5h4M9 13h6m-6 4h6',
} as const;
export function Icon({name}: {name:keyof typeof paths}) {
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]} /></svg>;
}
export function Notice({children,error=false}: {children?: string,error?:boolean}) {
  return <p className="notice" data-error={error} role="status">{children}</p>;
}
export function Modal({title,close,children}: {title:string,close:()=>void,children:ReactNode}) {
  const el=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const modal=el.current;
    const opener=document.activeElement;
    if (modal && !modal.open) modal.showModal();
    return ()=>{
      if (modal?.open) modal.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    };
  },[]);
  return <dialog ref={el} aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
    <div className="dialog-head"><h2>{title}</h2><button type="button" className="icon-button" onClick={close} aria-label="关闭"><Icon name="close"/></button></div>
    {children}
  </dialog>;
}
