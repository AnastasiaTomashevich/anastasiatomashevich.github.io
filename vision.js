'use strict';
(()=>{
  const root=document.documentElement;
  const panel=document.createElement('div');
  panel.className='vision-bar';
  panel.innerHTML=`
    <div class="wrap vision-inner">
      <button type="button" id="vision-toggle" aria-pressed="false" aria-controls="vision-options" aria-expanded="false">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12Q12-4 23 12Q12 28 1 12Z"/><circle cx="12" cy="12" r="4"/></svg>
        <span>Версия для слабовидящих</span>
      </button>
      <div id="vision-options" hidden>
        <label>Шрифт <select id="font-zoom"><option value="115">115%</option><option value="125">125%</option><option value="150">150%</option><option value="175">175%</option><option value="200">200%</option></select></label>
        <label>Цвета <select id="contrast"><option value="day">Чёрный на белом</option><option value="night">Белый на чёрном</option><option value="gold">Жёлтый на чёрном</option></select></label>
        <label><input id="text-only" type="checkbox"> Скрыть фотографии</label>
      </div>
    </div>`;
  document.body.prepend(panel);
  const get=id=>document.getElementById(id);
  const toggle=get('vision-toggle'),opts=get('vision-options'),size=get('font-zoom'),color=get('contrast'),hide=get('text-only');
  const key='mokry-nos-vision-1';
  let prefs={};
  try{prefs=JSON.parse(localStorage.getItem(key))||{}}catch{}
  let active=prefs.active===true;
  size.value=['115','125','150','175','200'].includes(prefs.size)?prefs.size:'125';
  color.value=['day','night','gold'].includes(prefs.color)?prefs.color:'day';
  hide.checked=prefs.hide===true;
  function apply(){
    opts.hidden=!active;
    toggle.setAttribute('aria-pressed',String(active));
    toggle.setAttribute('aria-expanded',String(active));
    toggle.querySelector('span').textContent=active?'Обычная версия':'Версия для слабовидящих';
    if(active){
      root.dataset.vision=color.value;
      root.style.fontSize=size.value+'%';
    }else{
      root.removeAttribute('data-vision');
      root.style.removeProperty('font-size');
    }
    root.classList.toggle('no-photos',active&&hide.checked);
    try{localStorage.setItem(key,JSON.stringify({active,size:size.value,color:color.value,hide:hide.checked}))}catch{}
  }
  toggle.addEventListener('click',()=>{active=!active;apply()});
  opts.addEventListener('change',apply);
  apply();

  const team=get('team-list'), more=document.querySelector('.more-doctors');
  if(!team||!more)return;
  let expanded=false;
  function showTeam(){
    const count=team.children.length;
    more.hidden=count<=2;
    if(count<=2)expanded=false;
    more.setAttribute('aria-expanded',String(expanded));
    more.textContent=expanded?'Свернуть':'Развернуть';
    team.classList.toggle('limited',!expanded);
  }
  more.addEventListener('click',()=>{
    expanded=!expanded;
    showTeam();
    if(expanded){
      const first=team.children[2];
      first.tabIndex=-1;
      first.focus({preventScroll:true});
      first.scrollIntoView({block:'nearest'});
    }else more.scrollIntoView({block:'nearest'});
  });
  new MutationObserver(showTeam).observe(team,{childList:true});
  showTeam();
})();

// Use a consistent touch target instead of browser-specific search icons.
for (const input of document.querySelectorAll('label.search input[type="search"]')) {
  const label=input.parentElement;
  const box=document.createElement('div');
  box.className='search clearable';
  const clear=document.createElement('button');
  clear.type='button';
  clear.className='clear-query';
  clear.setAttribute('aria-label','Очистить поиск');
  clear.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg>';
  box.append(...label.childNodes,clear);
  label.replaceWith(box);
  box.addEventListener('click',e=>{if(!clear.contains(e.target))input.focus()});
  clear.addEventListener('pointerdown',e=>e.preventDefault());
  clear.addEventListener('click',()=>{
    input.value='';
    input.focus({preventScroll:true});
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
}
