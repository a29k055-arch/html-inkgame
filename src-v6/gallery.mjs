import {artTitle,getLanguage} from '../src-v5/ui/i18n.js';
import {getSave} from './opening-save.mjs';
import {POND_ARTWORKS} from './artworks.mjs';

const words={
  zh:{revealed:'已显画',open:'可进入',locked:'未开启',enter:'选择这幅画',count:(n,total)=>'已显画 '+n+' / '+total},
  ja:{revealed:'完成',open:'プレイ可',locked:'未解放',enter:'この絵を選ぶ',count:(n,total)=>'完成した絵 '+n+' / '+total},
  en:{revealed:'Revealed',open:'Playable',locked:'Locked',enter:'Select painting',count:(n,total)=>n+' / '+total+' revealed'}
};

export function createGallery(artworks,{onSelect,onBackground}){
  const $=id=>document.getElementById(id);
  const gallery=$('gallery'),detail=$('paintingDetail'),grid=$('gallery-works');
  let selected=0,states={};
  const cards=[];
  function showDetail(index){
    selected=index;
    const art=artworks[index],lang=getLanguage(),w=words[lang],state=states[art.id];
    $('gallery-art-title').textContent=artTitle(art);
    detail.dataset.state=state.completed?'revealed':state.playable?'open':'locked';
    const image=$('gallery-full-art');
    if(image.src!==art.src)image.src=art.src;
    image.alt=artTitle(art);image.width=art.width;image.height=art.height;
    $('gallery-note').textContent=POND_ARTWORKS[index].note?.[lang]??'';
    $('gallery-background').hidden=!state.completed;
    $('gallery-enter').textContent=state.playable?w.enter:w.locked;
    $('gallery-enter').disabled=!state.playable;
    if(!detail.open)detail.showModal();
  }
  function refresh(){
    if(!gallery.open)return;
    states=getSave().progress.revealArtworks;
    const w=words[getLanguage()];
    $('gallery-total').textContent=w.count(Object.values(states).filter(s=>s.completed).length,artworks.length);
    artworks.forEach((art,i)=>{
      let card=cards[i];
      if(!card){
        card=document.createElement('button');card.type='button';card.className='painting-card';
        const image=new Image();image.loading='lazy';image.decoding='async';image.alt='';
        image.width=art.width;image.height=art.height;image.src=art.src;
        card.append(image,document.createElement('strong'),document.createElement('small'));
        card.addEventListener('click',()=>showDetail(i));
        grid.append(card);cards.push(card);
      }
      const state=states[art.id];
      card.dataset.state=state.completed?'revealed':state.playable?'open':'locked';
      card.querySelector('strong').textContent=artTitle(art);
      card.querySelector('small').textContent=w[card.dataset.state];
    });
    if(detail.open)showDetail(selected);
  }
  $('albumBtn').onclick=()=>{gallery.showModal();refresh();};
  $('gallery-home').onclick=()=>gallery.close();
  $('gallery-back').onclick=()=>detail.close();
  $('gallery-background').onclick=()=>{onBackground(artworks[selected].id);detail.close();gallery.close();};
  $('gallery-enter').onclick=()=>{if(states[artworks[selected].id].playable){detail.close();gallery.close();onSelect(selected);}};
  document.addEventListener('boku:language',refresh);
  return {refresh};
}
