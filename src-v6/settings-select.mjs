/** An accessible paper menu; source selects remain canonical values and events. */
export function enhanceSettingsSelects(dialog){
 const entries=[];let current=null,active=-1;
 const list=document.createElement('ul');list.className='setting-select-list';list.id='setting-select-choices';list.setAttribute('role','listbox');list.hidden=true;dialog.append(list);
 function labelFor(option,select){return select.id==='language'&&['zh','ja','en'].includes(option?.value)?option.value:null;}
 function sync(e){
  const o=e.select.selectedOptions[0];e.value.textContent=o?.textContent||'';
  const lang=labelFor(o,e.select);if(lang)e.value.lang=lang;else e.value.removeAttribute('lang');
  e.trigger.disabled=e.select.disabled;
 }
 function syncAll(){for(const e of entries)sync(e);}
 function close(){if(!current)return;current.trigger.setAttribute('aria-expanded','false');current.trigger.removeAttribute('aria-activedescendant');current=null;active=-1;list.hidden=true;list.replaceChildren();}
 function position(){
  if(!current)return;
  const rect=current.trigger.getBoundingClientRect(),outer=dialog.getBoundingClientRect();
  if(!rect.width||!dialog.open){close();return;}
  const area=current.trigger.closest('.settings-content')?.getBoundingClientRect();
  if(area&&(rect.bottom<=area.top||rect.top>=area.bottom)){close();return;}
  const gap=6,padding=8,innerLeft=outer.left+dialog.clientLeft,innerTop=outer.top+dialog.clientTop;
  const width=Math.min(Math.max(rect.width,190),outer.width-padding*2);
  const left=Math.max(outer.left+padding,Math.min(rect.right-width,outer.right-padding-width));
  const above=Math.max(0,rect.top-outer.top-padding-gap),below=Math.max(0,outer.bottom-padding-rect.bottom-gap);
  list.style.width=width+'px';list.style.maxHeight='none';
  const desired=Math.min(320,list.scrollHeight+2);
  const opensAbove=below<desired&&above>below,space=opensAbove?above:below;
  list.style.maxHeight=Math.min(320,Math.max(1,space))+'px';
  list.style.left=left-innerLeft+'px';
  list.style.top=(opensAbove?rect.top-gap-list.offsetHeight:rect.bottom+gap)-innerTop+'px';
 }
 function activate(i,scroll=true){
  if(!current||!list.children[i]||current.select.options[i]?.disabled)return;
  active=i;for(const [j,el] of Array.from(list.children).entries())el.dataset.active=String(j===i);
  current.trigger.setAttribute('aria-activedescendant',list.children[i].id);
  if(scroll){const item=list.children[i];if(item.offsetTop<list.scrollTop)list.scrollTop=item.offsetTop;else if(item.offsetTop+item.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=item.offsetTop+item.offsetHeight-list.clientHeight;}
 }
 function choose(i){
  if(!current)return;
  const e=current,o=e.select.options[i];if(!o||o.disabled)return;
  close();e.select.selectedIndex=i;sync(e);e.trigger.focus({preventScroll:true});
  e.select.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function open(e){
  if(!e.select.options.length||e.select.disabled)return;
  if(current===e){close();return;}
  close();sync(e);current=e;list.replaceChildren();list.setAttribute('aria-labelledby',e.label.id);
  for(const [i,o] of Array.from(e.select.options).entries()){
   const el=document.createElement('li');el.className='setting-select-option';el.id='setting-select-choice-'+i;el.setAttribute('role','option');
   el.setAttribute('aria-selected',String(i===e.select.selectedIndex));el.setAttribute('aria-disabled',String(o.disabled));el.textContent=o.textContent;
   const lang=labelFor(o,e.select);if(lang)el.lang=lang;
   el.onpointermove=ev=>{if(ev.pointerType==='mouse')activate(i,false);};
   el.onmousedown=ev=>ev.preventDefault(); // keep keyboard focus on the combobox
   el.onclick=()=>choose(i);list.append(el);
  }
  e.trigger.setAttribute('aria-expanded','true');list.hidden=false;position();
  const first=e.select.selectedIndex>=0&&!e.select.options[e.select.selectedIndex].disabled?e.select.selectedIndex:Array.from(e.select.options).findIndex(o=>!o.disabled);
  activate(first);
 }
 function step(direction){
  if(!current)return;const n=current.select.options.length;
  for(let j=1;j<=n;j++){const i=(active+direction*j+n)%n;if(!current.select.options[i].disabled){activate(i);return;}}
 }
 for(const select of dialog.querySelectorAll('.settings-page select')){
  const row=select.parentElement,label=row.firstElementChild;
  const group=document.createElement('div');group.className='setting-select-row';row.replaceWith(group);group.append(label);
  label.id=label.id||'select-label-'+select.id;select.setAttribute('aria-labelledby',label.id);
  const wrap=document.createElement('div');wrap.className='setting-select-wrap';group.append(wrap);wrap.append(select);
  select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  const trigger=document.createElement('button'),value=document.createElement('span');trigger.type='button';trigger.className='setting-select-trigger';trigger.id='select-trigger-'+select.id;value.id='select-value-'+select.id;
  trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',list.id);trigger.setAttribute('aria-labelledby',label.id+' '+value.id);trigger.append(value);wrap.append(trigger);
  const e={select,trigger,value,label};entries.push(e);
  trigger.onclick=()=>open(e);
  trigger.onkeydown=event=>{
   const key=event.key,expanded=current===e;
   if(key==='Escape'&&expanded){event.preventDefault();event.stopPropagation();close();return;}
   if(key==='Tab'){close();return;}
   if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(key)){
    event.preventDefault();
    if(!expanded){open(e);return;}
    if(key==='Enter'||key===' '){choose(active);return;}
    if(key==='ArrowDown'||key==='ArrowUp'){step(key==='ArrowDown'?1:-1);return;}
    const choices=Array.from(select.options);if(key==='End')choices.reverse();const o=choices.find(o=>!o.disabled);if(o)activate(Array.from(select.options).indexOf(o));
   }else if(expanded&&key.length===1&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
    const options=Array.from(select.options);for(let j=1;j<=options.length;j++){const i=(active+j+options.length)%options.length;if(!options[i].disabled&&options[i].textContent.trim().toLocaleLowerCase().startsWith(key.toLocaleLowerCase())){activate(i);event.preventDefault();break;}}
   }
  };
  select.addEventListener('change',()=>sync(e));
  new MutationObserver(()=>{if(current===e)close();sync(e);}).observe(select,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','selected']});
  sync(e);
 }
 document.addEventListener('pointerdown',event=>{if(current&&!current.trigger.contains(event.target)&&!list.contains(event.target))close();},true);
 dialog.addEventListener('close',close);dialog.querySelector('.settings-content').addEventListener('scroll',position,{passive:true});window.addEventListener('resize',position);
 return {sync:syncAll,close};
}
