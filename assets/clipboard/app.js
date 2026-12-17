const $=id=>document.getElementById(id);
const say=t=>{$('status').textContent=t};
let token='', query='', next=null, generation=0;
async function request(path, key, method='GET', term=''){
  const res=await fetch(path,{method,headers:{Authorization:'Bearer '+key,'X-Clip-Search':encodeURIComponent(term)},cache:'no-store'});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error??'请求失败');
  return data;
}
function lock(focus=true){
  generation++;token='';query='';next=null;$('q').value='';
  $('items').replaceChildren();$('history').hidden=true;$('unlock').hidden=false;
  $('more').hidden=true;say('已锁定。');if(focus)$('token').focus();
}
function row(item, epoch){
  const li=document.createElement('li'), top=document.createElement('article');
  const time=document.createElement('time'), pre=document.createElement('pre');
  const d=new Date(item.created_at);
  time.dateTime=d.toISOString();time.textContent=d.toLocaleString();pre.textContent=item.content;
  top.append(time);
  function action(label,fn){
    const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;
    b.onclick=async()=>{if(epoch!==generation)return;b.disabled=true;try{await fn()}catch(e){if(epoch===generation)say(e.message)}finally{b.disabled=false}};
    top.append(b);
  }
  action('复制',async()=>{await navigator.clipboard.writeText(item.content);if(epoch===generation)say('已复制。')});
  action('删除',async()=>{if(!confirm('从历史中删除这条记录？'))return;
    await request('/api/clipboard/clips/'+item.id,token,'DELETE');
    if(epoch===generation){li.remove();say('已删除。')}
  });
  li.append(top,pre);return li;
}
async function load(reset){
  const epoch=++generation,key=token;
  if(reset){next=null;$('items').replaceChildren();$('more').hidden=true}
  else for(const li of $('items').children){
    // Existing rows are recreated below so their actions belong to this view.
    li.dataset.stale='yes';
  }
  const params=new URLSearchParams();
  if(next)params.set('before',next);
  const more=$('more');more.disabled=true;say('读取中…');
  try{
    const data=await request('/api/clipboard/clips?'+params,key,'GET',query);
    if(epoch!==generation)return;
    for(const li of [...$('items').children])if(li.clip)li.replaceWith(makeRow(li.clip,epoch));
    $('items').append(...data.items.map(x=>makeRow(x,epoch)));
    next=data.next;more.hidden=!next;
    $('unlock').hidden=true;$('history').hidden=false;
    say($('items').children.length?'':'没有匹配的记录。');
  }catch(e){
    if(epoch!==generation)return;
    for(const li of [...$('items').children])if(li.clip)li.replaceWith(makeRow(li.clip,epoch));
    if($('history').hidden)token='';
    say(e.message);
  }finally{if(epoch===generation)more.disabled=false}
}
function makeRow(x,g){const n=row(x,g);n.clip=x;return n}
$('unlock').onsubmit=e=>{e.preventDefault();token=$('token').value.trim();$('token').value='';query='';load(true)};
$('search').onsubmit=e=>{e.preventDefault();query=$('q').value;load(true)};
$('more').onclick=()=>load(false);
$('lock').onclick=()=>lock();
window.addEventListener('pagehide',()=>{if(token)lock(false)});
