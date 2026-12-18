'use client';

import type { ReactNode, ComponentProps } from 'react';
import { GlassButton } from './liquid-glass/glass-button';
import { GlassDialog, GlassDialogContent, GlassDialogTitle } from './liquid-glass/glass-dialog';
export { GlassInput } from './liquid-glass/glass-input';
export { GlassCard } from './liquid-glass/glass-card';
export { GlassLayer } from './liquid-glass/glass-layer';
export { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from './liquid-glass/glass-button-group';
export { GlassSelect } from './liquid-glass/glass-select';

export function Button({className='',children,...props}:ComponentProps<typeof GlassButton>){
  const tinted=className.split(' ').some(c=>c==='primary'||c==='danger');
  const raised=className.split(' ').includes('key-button');
  return <GlassButton {...props} material={tinted||!raised?'tinted':'clear'} size="lg" pull={false}
    className={'app-button rounded-[14px] '+(raised||tinted?'':'app-flat ')+className}>{children}</GlassButton>;
}

const paths = {
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  send: 'm22 2-7 20-4-9-9-4 20-7ZM11 13 22 2',
  key: 'M16 3a5 5 0 0 0-4.5 7L3 18.5V22h3l2-2h2v-2l4-4a5 5 0 1 0 2-11Z',
  copy: 'M8 8h12v13H8zM16 5V3H3v13h2',
  search: 'M21 21l-4.4-4.4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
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
export function Modal({title,close,children,footer,variant}: {title:string,close:()=>void,children:ReactNode,footer?:ReactNode,variant?:'credential'|'record'}) {
  return <GlassDialog open onOpenChange={open=>{if(!open)close();}}>
    <GlassDialogContent className="app-dialog" data-variant={variant} tint={0.98} blur={2}>
      <div className="dialog-head">
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <Button type="button" className="icon-button" onClick={close} aria-label="关闭"><Icon name="close"/></Button>
      </div>
      <div className="dialog-body">{children}</div>
      {footer&&<div className="dialog-actions">{footer}</div>}
    </GlassDialogContent>
  </GlassDialog>;
}
