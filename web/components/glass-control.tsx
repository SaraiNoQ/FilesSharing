'use client';

import { GlassCard } from './liquid-glass/glass-card';
import { GlassLayer } from './liquid-glass/glass-layer';

export default function GlassEnhancement({part}:{part:'button'|'surface'}){
  return part==='button'
    ? <GlassLayer material="clear" pull={false}/>
    : <GlassCard aria-hidden="true" className="glass-sheet rounded-[32px]" tint={0.72} blur={3}/>;
}
