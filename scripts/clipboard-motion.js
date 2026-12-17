import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
gsap.registerPlugin(Flip);
const $ = selector => document.querySelector(selector);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const allowed = () => !reduced.matches && !document.hidden;
const tween = (node, options) => gsap.to(node,{overwrite:'auto',...options});
const reveal = (node) => {
  if (allowed()) gsap.fromTo(node,{opacity:.55,y:6},{opacity:1,y:0,duration:.24,ease:'power2.out',overwrite:'auto',clearProps:'transform,opacity'});
};
let initialized=false;
export const motion = {
  init() {
    if(initialized)return;initialized=true;
    const media=gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)',()=>{
      if (!history.state?.filesSharingEntered && performance.getEntriesByType('navigation')[0]?.type==='navigate' && allowed()) {
        try { history.replaceState({...history.state,filesSharingEntered:true},''); } catch {}
        gsap.timeline({defaults:{ease:'power3.out',clearProps:'transform,opacity'}})
          .from('.ambient',{y:12,duration:.72},0)
          .from('.workspace',{y:14,opacity:.55,duration:.48},0)
          .from('.folder img',{scale:.94,duration:.42},.11);
      }
    });
    media.add('(prefers-reduced-motion: no-preference) and (pointer: fine) and (hover: hover)',()=>{
      const panel=$('.workspace'),glint=$('.glint'),ambient=$('.ambient');
      const gx=gsap.quickTo(glint,'x',{duration:.3,ease:'power2.out'});
      const ax=gsap.quickTo(ambient,'x',{duration:.3,ease:'power2.out'});
      let bounds;
      const reset=()=>{gx(0);ax(0);};
      const enter=()=>{bounds=panel.getBoundingClientRect();};
      const move=e=>{
        if(!bounds||!allowed()||document.activeElement?.matches('input, textarea, select')){reset();return;}
        const position=Math.max(-1,Math.min(1,(e.clientX-bounds.left)/bounds.width*2-1));
        gx(position*12);ax(-position*5);
      };
      panel.addEventListener('pointerenter',enter);
      panel.addEventListener('pointermove',move);
      panel.addEventListener('pointerleave',reset);
      panel.addEventListener('focusin',reset);
      window.addEventListener('resize',enter);
      document.addEventListener('visibilitychange',reset);
      return ()=>{
        panel.removeEventListener('pointerenter',enter);panel.removeEventListener('pointermove',move);
        panel.removeEventListener('pointerleave',reset);panel.removeEventListener('focusin',reset);
        window.removeEventListener('resize',enter);document.removeEventListener('visibilitychange',reset);
        gsap.set([glint,ambient],{clearProps:'transform'});
      };
    });
    reduced.addEventListener('change',()=>{
      if (!reduced.matches) return;
      const nodes=[...document.querySelectorAll('.glint,.ambient,.workspace,.folder,.folder img,.ripple,#selected,#file-result,#search,dialog,.column,#send svg,#items li,#items svg')];
      gsap.killTweensOf(nodes);
      gsap.set(nodes,{clearProps:'transform,opacity,backgroundColor'});
      document.querySelectorAll('.ripple, .removing').forEach(node=>node.remove());
    });
  },
  reveal,
  dialog(node){if(allowed())gsap.fromTo(node,{y:8,scale:.985,opacity:.65},{y:0,scale:1,opacity:1,duration:.18,overwrite:true,clearProps:'transform,opacity'});},
  panel(node,dir){if(allowed())gsap.fromTo(node,{x:dir*8,opacity:.65},{x:0,opacity:1,duration:.2,overwrite:true,clearProps:'transform,opacity'});},
  hover(on){if(allowed())tween($('.folder'),{y:on?-8:0,scale:on?1.045:1,rotation:on?-3:0,duration:on?.2:.16,ease:'power2.out'});},
  drop(zone,event){
    if(!allowed())return;
    const box=zone.getBoundingClientRect(),ring=document.createElement('span');
    ring.className='ripple';ring.style.left=event.clientX-box.left+'px';ring.style.top=event.clientY-box.top+'px';zone.append(ring);
    gsap.fromTo(ring,{scale:.25,opacity:.28},{scale:1.4,opacity:0,duration:.38,delay:.06,onComplete:()=>ring.remove()});
  },
  sent(button,done){if(!allowed())return false; tween(button.querySelector('svg'),{x:10,y:-7,opacity:0,duration:.18,onComplete:done});return true;},
  capture(nodes){if(allowed()&&nodes.length){Flip.killFlipsOf(nodes);return Flip.getState(nodes);}},
  reflow(state){if(allowed())Flip.from(state,{duration:.26,ease:'power2.out',nested:true});},
  arrive(nodes){
    if(!allowed()||!nodes.length)return;
    gsap.fromTo(nodes,{y:-6,opacity:0},{y:0,opacity:1,duration:.26,overwrite:'auto',clearProps:'transform,opacity'});
    gsap.fromTo(nodes,{backgroundColor:'#b9d6ff71'},{backgroundColor:'transparent',duration:.65,clearProps:'backgroundColor'});
  },
  tick(button){if(allowed())gsap.fromTo(button.querySelector('svg'),{scale:.86},{scale:1,duration:.16,clearProps:'transform'});},
  remove(row){
    if(!allowed())return false;
    row.classList.add('removing');row.inert=true;
    tween(row,{x:-8,opacity:0,duration:.13,onComplete:()=>{
      if (!row.parentNode) return;
      const next=[...row.parentNode.children].slice(0,4).filter(node=>node!==row);
      const state=allowed()&&next.length?Flip.getState(next):null;
      row.remove();
      if(state)Flip.from(state,{duration:.22,ease:'power2.out'});
    }});
    return true;
  },
};
