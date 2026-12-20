'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const nav = $('#nav'), burger = $('#hamburger');

function toggleNav(open) {
  nav.classList.toggle('shown',open);
  burger.setAttribute('aria-expanded',String(open));
  burger.setAttribute('aria-label',open ? 'Закрыть меню' : 'Открыть меню');
  if (open) nav.querySelector('a').focus({preventScroll:true});
}
burger.addEventListener('click',()=>toggleNav(!nav.classList.contains('shown')));
document.addEventListener('click',e=>{
  if (!burger.contains(e.target) && nav.classList.contains('shown')) toggleNav(false);
});
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && nav.classList.contains('shown')) {
    toggleNav(false);
    burger.focus();
  }
});
document.addEventListener('focusin',e=>{
  if (nav.classList.contains('shown') && !e.target.closest('.topbar')) toggleNav(false);
});
matchMedia('(max-width:1000px)').addEventListener('change',()=>toggleNav(false));

for(const dialog of $$('dialog')){
  dialog.querySelector('.close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();
  });
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-appointment]');
  if(!button)return;
  const doctor=button.closest('.doctor')?.dataset.name;
  $('#who').textContent=doctor||'';
  $('#copy-result').textContent='';
  $('#appointment').showModal();
});
$('.copy').addEventListener('click',async()=>{
  try{
    await navigator.clipboard.writeText('+375339133911');
    $('#copy-result').textContent='Номер скопирован';
  }catch{
    $('#copy-result').textContent='Номер для копирования +375339133911';
  }
});
document.addEventListener('click',event=>{
  const button=event.target.closest('.photo');
  if(!button)return;
  const portrait=button.querySelector('img'), zoom=$('#photo-dialog img');
  zoom.referrerPolicy='no-referrer';
  zoom.src=portrait.src;
  zoom.alt=portrait.alt;
  $('#photo-dialog').showModal();
});

// The clinic publishes one Google Sheet per category. Keep a dated local copy
// for use while the published data is loading or unavailable.
const googleSheet='https://docs.google.com/spreadsheets/d/1zjM52OG5uKWlBHX7Jii0S6R7vWiUf4iet5nFj8vKWqo/';
const sheetRoot='https://docs.google.com/spreadsheets/d/e/2PACX-1vQ2DN5PCwXjhnlQdG5pW5LUk1v7jjo9RrHCwWxY8eJK0NpVNWunZqadt5PfRBjNzVUMeibkhomGCxfo/';
const sheetLink=gid=>googleSheet+'edit#gid='+gid;
const snapshot=$('#price-data').dataset.date;
const sections=$$('[data-price]').map(btn=>({
  id:btn.dataset.price,
  name:btn.querySelector('span').textContent, link:btn.href,
  groups:[], live:false, loading:null
}));
const prices=$('#prices'), rows=$('#rows'), find=$('#find'), filter=$('#filter');
let active=null, queryRevision=0;
const local=Promise.resolve().then(()=>{
  const data=JSON.parse($('#price-data').textContent);
  for(const section of sections)section.groups=groupPrices(data[section.id]);
}).catch(()=>{ /* The direct sheet link is always available. */ });

function refresh(section){
  if(section.loading)return section.loading;
  if(section.live && Date.now()-section.updated<5*60*1000)return Promise.resolve();
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8000);
  const request=url=>fetch(url,{
    credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal
  }).then(async response=>{
    if(!response.ok)throw Error('No current prices');
    const data=parseCSV(await response.text());
    const list=groupPrices(data);
    if(list.reduce((n,g)=>n+g.items.length,0)<3)throw Error('Incomplete data');
    section.groups=list;
    section.updated=Date.now();
    section.live=true;
  });
  section.loading=request(googleSheet+'export?format=csv&gid='+section.id)
    .catch(()=>request(sheetRoot+'pub?gid='+section.id+'&single=true&output=csv'))
    .catch(()=>{section.live=false;}).finally(()=>{
    clearTimeout(timeout);
    section.loading=null;
  });
  return section.loading;
}

function node(tag,cls='',text=''){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  el.textContent=text;
  return el;
}
function itemLine(item){
  const line=node('div','price-line');
  line.append(node('span','price-name',item.name),node('strong','',item.cost));
  return line;
}
function matching(section,query){
  const words=keywords(query);
  const title=section.id==='955354986'?'':normalize(section.name);
  return section.groups.map(group=>({
    ...group,items:group.items.filter(item=>words.every(w=>item.index.includes(w)||title.includes(w)))
  })).filter(group=>group.items.length);
}
function renderGroup(group,heading='h3'){
  const block=node('div','price-group');
  block.append(node(heading,'',group.title));
  for (const note of group.notes)block.append(node('p','detail-note',note));
  for(const item of group.items)block.append(itemLine(item));
  return block;
}
const category=$('#price-category'), switchPrice=$('#open-tariffs'), priceNote=$('#price-status');
const fullList={name:'Прайс-лист клиники'};
for (const s of sections) category.add(new Option(s.name,s.id));
let previousSection=null, revision=0;

function renderRows(reset=true){
  if(!active)return;
  const full=active===fullList, scroll=rows.scrollTop;
  const selection=full?sections.filter(s=>!category.value||s.id===category.value):[active];
  const view=document.createDocumentFragment();
  let total=0;
  for(const s of selection){
    const groups=matching(s,filter.value);
    if(groups.length===0 && (filter.value.trim()||s.groups.length))continue;
    const block=node('section','price-block');
    {
      const title=node('div','group-top');
      const original=node('a','text-link','Открыть в Google Таблицах');
      original.href=sheetLink(s.id);
      original.target='_blank';
      original.rel='noopener noreferrer';
      original.setAttribute('aria-label','Открыть в Google Таблицах — '+s.name);
      if(full)title.append(node('h3','',s.name));
      const print=node('a','text-link','Версия для печати');
      print.href=s.link;
      print.target='_blank';
      print.rel='noopener';
      title.append(print,original);
      block.append(title);
    }
    for(const group of groups){
      total+=group.items.length;
      block.append(renderGroup(group,full?'h4':'h3'));
    }
    if(!groups.length)block.append(node('p','notice','Не удалось загрузить цены. Откройте таблицу или позвоните в клинику.'));
    view.append(block);
  }
  if(!view.childElementCount)view.append(node('p','notice',full?'Ничего не нашли. Попробуйте другое название или раздел.':'Такой услуги в разделе не нашлось. Попробуйте другое название.'));
  rows.replaceChildren(view);
  rows.scrollTop=reset?0:scroll;
  const current=selection.filter(s=>s.live).length;
  const info=current===selection.length?'Цены в бел. руб.':current?'Часть цен от '+snapshot:'Цены от '+snapshot;
  priceNote.textContent=full?('Найдено услуг — '+total+' · '+info):info;
}
async function openPrice(section,query='',scroll=0){
  const turn=++revision;
  const full=section===fullList;
  active=section;
  $('#list-title').textContent=section.name;
  category.hidden=!full;
  category.value='';
  filter.placeholder=full?'Найти услугу':'Найти в разделе';
  filter.setAttribute('aria-label',full?'Поиск по прайс-листу':'Найти услугу в разделе');
  filter.value=query;
  switchPrice.hidden=full&&!previousSection;
  switchPrice.textContent=full?'Назад к разделу':'Прайс-лист клиники';
  if(!prices.open)prices.showModal();
  else $('#prices .close').focus({preventScroll:true});
  await local;
  if(turn!==revision||!prices.open)return;
  renderRows();
  rows.scrollTop=scroll;
  if(full)await Promise.all(sections.map(refresh));
  else await refresh(section);
  if(turn===revision&&prices.open)renderRows(false);
}
$$('[data-price]').forEach((button,i)=>button.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!prices.showModal)return;
  event.preventDefault();
  openPrice(sections[i]);
}));
$('#all-prices').addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!prices.showModal)return;
  event.preventDefault();openPrice(fullList);
});
for(const shortcut of $$('[data-search]'))shortcut.addEventListener('click',()=>openPrice(fullList,shortcut.dataset.search));
switchPrice.addEventListener('click',()=>{
  if(active===fullList){
    if(!previousSection)return;
    const last=previousSection;
    previousSection=null;
    openPrice(last.section,last.query,last.scroll);
  }else if(active){
    previousSection={section:active,query:filter.value,scroll:rows.scrollTop};
    openPrice(fullList);
  }
});
prices.addEventListener('close',()=>{active=null;previousSection=null;revision++;});
filter.addEventListener('input',()=>renderRows());
category.addEventListener('change',()=>renderRows());

function searchResults(q){
  const result=$('#results');
  result.replaceChildren();
  if(!q)return;
  let found=0;
  for(const section of sections){
    const matches=matching(section,q);
    const items=matches.flatMap(group=>group.items);
    if(!items.length)continue;
    found+=items.length;
    const block=node('div','price-group');
    block.append(node('h3','',section.name));
    for(const item of items.slice(0,4))block.append(itemLine(item));
    const see=node('button','text-link',items.length>4?'Все результаты в разделе ('+items.length+')':'Условия и цены раздела');
    see.setAttribute('aria-haspopup','dialog');
    see.addEventListener('click',()=>openPrice(section,q));
    block.append(see);
    result.append(block);
  }
  $('#matches').textContent='Найдено услуг — '+found;
  if(!found){
    result.append(node('p','notice','Ничего не нашли. Попробуйте более короткое название или уточните услугу по телефону.'));
    const phone=node('a','text-link','+375 (33) 913-39-11');
    phone.href='tel:+375339133911';
    result.append(phone);
  }
  if(sections.some(s=>!s.live))result.prepend(node('p','detail-note','Для части услуг показаны цены от '+snapshot+'. Уточните стоимость при записи.'));
}

let timer;
find.addEventListener('input',async()=>{
  const revision=++queryRevision;
  clearTimeout(timer);
  const q=find.value.trim();
  $('#categories').hidden=!!q;
  $('#results').hidden=!q;
  if(!q){$('#matches').textContent='';return}
  await local;
  if(revision!==queryRevision)return;
  searchResults(q);
  timer=setTimeout(async()=>{
    await Promise.all(sections.map(refresh));
    if(revision===queryRevision && !prices.open)searchResults(q);
  },350);
});

// Open a full-viewport map without changing the map URL or replacing the inline map.
const mapScreen=$('#map-screen'), expandMap=$('.expand');
expandMap.addEventListener('click',()=>{
  const copy=$('.map iframe').cloneNode(false);
  copy.loading='eager';
  mapScreen.append(copy);
  mapScreen.showModal();
});
mapScreen.addEventListener('close',()=>mapScreen.querySelector('iframe')?.remove());

// Calendar artwork is confined to the photo. Never display more than one scene.
function seasonFor(month,day){
  if((month===12 && day>=24)||(month===1 && day<=8))return 'frost';
  if(month===3 && day===8)return 'tulips';
  if(month===7 && day===3)return 'independence';
  if(month===12 || month<3)return 'winter';
  if(month<6)return 'spring';
  if(month<9)return 'sunshine';
  return 'autumn';
}
const seasonArt={
  winter:'<path d="M50 7v86M13 29l74 42M13 71l74-42M38 17l12 12 12-12M38 83l12-12 12 12M15 44l16-5-4-16M73 77l-4-16 16-5M15 56l16 5-4 16M73 23l-4 16 16 5"/>',
  sunshine:'<circle cx="50" cy="50" r="25" fill="#ffb535"/><path d="M50 3v10m0 74v10M3 50h10m74 0h10M17 17l7 7m52 52 7 7M17 83l7-7m52-52 7-7M41 51q9 14 18 0"/>',
  autumn:'<path fill="#f69752" d="M82 9C67 22 17 10 16 55c0 26 33 35 50 22C92 56 73 35 82 9Z"/><path d="M14 91 61 36M39 62l23-2M39 62l-1-18"/>',
  spring:'<path d="M51 56v36m0-7Q24 89 21 68q26-2 30 17Z" fill="#89c798"/><path fill="#fffdf7" d="M50 21C66-6 88 21 72 33c31 0 19 34-3 24 8 24-17 30-22 8-10 18-34 7-21-12C0 57 7 25 29 32 16 9 44 3 50 21Z"/><circle cx="49" cy="42" r="11" fill="#ffb536"/>',
  tulips:'<path d="M50 94 22 45m28 49V33m0 61 28-49"/><path d="M50 87Q36 62 12 70q12 18 38 17Zm0 0q21-29 40-20-10 19-40 20Z" fill="#80c597"/><path fill="#f48c8e" d="M36 8 50 18 63 8v16q-12 27-27 0Zm-31 21 14 8 9-11 5 15Q30 62 12 46Zm60 11 4-14 10 11 14-7-6 17q-19 13-22-7Z"/>',
  independence:'<path d="M17 92V12"/><path fill="#d64e53" d="M18 17C45 4 54 33 89 16v47c-29 15-46-13-71 1Z"/><path fill="#4a9763" d="M18 51c27-12 42 13 71-1v15c-29 15-46-13-71 1Z"/><path stroke="white" d="M27 21v35"/>',
  frost:'<path fill="#fff" d="M21 39Q8 79 50 95 92 80 79 39Z"/><path fill="#f9c7a4" d="M24 39h52q-1 26-26 26T24 39Z"/><path fill="#d9524e" d="M20 33Q26-5 72 9l17 20-16-2 4 9Z"/><circle cx="88" cy="31" r="8" fill="#fff"/><rect x="14" y="29" width="68" height="14" rx="7" fill="#fff"/><path d="M39 51v2m22-2v2M46 69q4 5 8 0"/><path fill="#fff" d="M50 59q-8-7-25 7 14 9 25-2 11 11 25 2-17-14-25-7Z"/><circle cx="50" cy="59" r="5" fill="#ed8670"/>'
};
const [month,day]=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Minsk',month:'numeric',day:'numeric'}).format(new Date()).split('/').map(Number);
const season=seasonFor(month,day);
const picture=$('.dog'), art=$('.heart');
art.setAttribute('viewBox','0 0 100 100');
art.setAttribute('stroke','currentColor');
art.setAttribute('stroke-width',season==='frost'?'4':'5');
art.setAttribute('stroke-linejoin','round');
art.setAttribute('stroke-linecap','round');
art.innerHTML=seasonArt[season];
art.classList.add(season);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function snow(){
  if(document.documentElement.hasAttribute('data-vision') || reduceMotion.matches || season!=='winter' || picture.querySelector('.snow'))return;
  const layer=node('span','snow');
  layer.setAttribute('aria-hidden','true');
  [7,21,34,67,81,92,27,73,4,96,59,40].forEach((left,i)=>{
    const dot=node('i');
    dot.innerHTML='<svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">'+seasonArt.winter+'</svg>';
    dot.style.left=left+'%';
    dot.style.animationDelay=(i*.15)+'s';
    dot.style.width=dot.style.height=(i%3*4+16)+'px';
    layer.append(dot);
  });
  picture.append(layer);
  setTimeout(()=>layer.remove(),4800);
}
snow();
for(const pet of $$('.pet')){
  let hide;
  function play(){
    if(pet.classList.contains('playing'))return;
    if(pet===picture)snow();
    pet.classList.add('playing');
    clearTimeout(hide);
    hide=setTimeout(()=>pet.classList.remove('playing'),1250);
  }
  pet.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')play()});
  pet.addEventListener('click',play);
}

// Retain existing analytics integrations only when enabled in this browser.
const consent='clinic-stats-v1';
function permitted(){
  try{return localStorage.getItem(consent)==='yes'}catch{return false}
}
function statistics(){
  if(!permitted() || !['vetdapamoga.by','www.vetdapamoga.by'].includes(location.hostname) || $('#ga'))return;
  const ga=document.createElement('script');
  ga.id='ga';
  ga.async=true;
  ga.src='https://www.googletagmanager.com/gtag/js?id=G-YVR5JPQZ5W';
  window.dataLayer=window.dataLayer||[];
  function gtag(){window.dataLayer.push(arguments)}
  gtag('js',new Date());
  gtag('config','G-YVR5JPQZ5W',{allow_google_signals:false,allow_ad_personalization_signals:false});
  document.head.append(ga);
  const img=new Image();
  img.referrerPolicy='no-referrer';
  img.alt='Счётчик посещений';
  img.src='https://hitwebcounter.com/counter/counter.php?page=19937566&style=0006&nbdigits=5&type=page&initCount=0';
  $('#counter').replaceChildren(img);
  $('#counter').hidden=false;
}
statistics();
$('#privacy').addEventListener('click',()=>{
  $('#stat-value').textContent=permitted()?'Сейчас статистика включена.':'Сейчас статистика отключена.';
  $('#stats').showModal();
});
for(const choice of ['yes','no'])$('#'+choice+'-stats').addEventListener('click',()=>{
  try{localStorage.setItem(consent,choice)}catch{
    $('#stat-value').textContent='Браузер не разрешил сохранить выбор.';
    return;
  }
  $('#stats').close();
  if(choice==='yes')statistics();
  else if($('#ga')){
    window['ga-disable-G-YVR5JPQZ5W']=true;
    for(const entry of document.cookie.split(';')){
      const key=entry.split('=')[0].trim();
      if(/^_ga($|_)/.test(key)){
        for(const domain of ['','; Domain=vetdapamoga.by'])document.cookie=key+'=; Max-Age=0; Path=/'+domain;
      }
    }
    location.reload();
  }
});

// Both mascots share one hint so the page stays quiet on touch and desktop.
(()=>{
  const helpers=$('.helpers'), tip=$('#pet-tip');
  const messages={
    kitten:[
      'Мяу! Я поеду в переноске. Положите внутрь мою любимую подстилку.',
      'В клинике оставьте меня в переноске, пока врач не попросит выйти.',
      'Если я уже сдавал анализы, возьмите с собой результаты.'
    ],
    puppy:[
      'Гав! Если я иду на поводке, не забудьте мой намордник.',
      'Идём на прививку? Возьмите мой ветеринарный паспорт, если он у вас есть.',
      'Идём на УЗИ? При записи спросите у врача, как меня подготовить.'
    ]
  };
  for(const friend of $$('.friend')){
    const name=friend.dataset.friend;
    const count=document.createElement('span');
    count.className='tip-count';
    const label=friend.getAttribute('aria-label');
    friend.append(count);
    function position(n){
      count.textContent=n+'/'+messages[name].length;
      friend.setAttribute('aria-label',label+', '+(n?n+' из '+messages[name].length:'всего '+messages[name].length));
    }
    position(0);
    let next=0, timer, hoveredAt=-Infinity;
    function speak(){
      helpers.dataset.speaker=name;
      position(next+1);
      tip.textContent=messages[name][next];
      next=(next+1)%messages[name].length;
      clearTimeout(timer);
      friend.classList.remove('talk');
      void friend.offsetWidth;
      friend.classList.add('talk');
      timer=setTimeout(()=>friend.classList.remove('talk'),740);
    }
    friend.addEventListener('pointerenter',event=>{
      if(event.pointerType==='mouse'){hoveredAt=performance.now();speak()}
    });
    friend.addEventListener('click',event=>{
      if(!event.detail||performance.now()-hoveredAt>600)speak();
      hoveredAt=-Infinity;
    });
  }
})();
