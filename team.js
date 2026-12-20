'use strict';
// The snapshot stays readable if either external service is temporarily unreachable.
(()=>{
  const service='https://mokry-nos-grodno.orderlytruffle512.chatgpt.site/api/team';
  const sheet='https://docs.google.com/spreadsheets/d/1Qs6SAe8xx_aHygrBMANedUYaDKOkMP2r0nHj0ktOpVI/export?format=csv';
  const localPhotos={
    'томашевич.jpg':'18xBPzDhbWjkppGVr1TO3C2fFbN-0GerD',
    'шимак.jpg':'1a4gNXsR8XcL_iRyNZPpznfDDB_5kQ156'
  };
  const host=document.querySelector('.duo');
  const template=host.querySelector('.doctor');
  const stored=new Map([...host.children].map(card=>[card.dataset.name,card.querySelector('.photo img')?.src]));
  const norm=s=>(s||'').trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
  async function get(url,asJson){
    const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
    try{
      const res=await fetch(url,{signal:c.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok)throw Error('Source unavailable');
      if(asJson)return await res.json();
      const [labels,...grid]=parseCSV(await res.text(),true);
      const keys=labels.map(norm);
      if(!['фио','специализация','наименование фото'].every(key=>keys.includes(key)))throw Error('Unexpected team format');
      return grid.filter(r=>r[keys.indexOf('фио')]).map(r=>{
        const col=key=>r[keys.indexOf(key)]||'';
        const filename=norm(col('наименование фото'));
        const id=(col('Ссылка на фото'.toLowerCase()).match(/(?:\/d\/|[?&]id=)([\w-]{12,100})/)||[])[1]||localPhotos[filename]||'';
        return {name:col('фио'),role:col('должность'),speciality:col('специализация'),description:col('описание'),filename,id};
      });
    }finally{clearTimeout(timer)}
  }
  function placeholder(){
    const prop=document.createElement('div'),image=new Image();
    prop.className='placeholder';
    image.alt='';image.src='assets/paw.svg';
    prop.append(image);
    return prop;
  }
  function portrait(p){
    let backup=stored.get(p.name);
    const valid=/^[a-zA-Z0-9_-]{12,100}$/.test(p.id||'');
    if(!p.filename||(!valid&&!backup))return placeholder();
    const button=document.createElement('button');
    button.className='photo';
    button.setAttribute('aria-label','Увеличить фото — '+p.name);
    button.setAttribute('aria-haspopup','dialog');
    const img=new Image(1024,1536);
    img.alt=p.name;
    img.loading='lazy';
    img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>{
      if(backup&&img.src!==backup){img.src=backup;backup=null}
      else button.replaceWith(placeholder());
    });
    img.src=valid?'https://lh3.googleusercontent.com/d/'+p.id+'=w1024?rev='+Math.floor(Date.now()/300000):backup;
    button.append(img);
    const icon=template?.querySelector('.photo .icon');
    if(icon)button.append(icon.cloneNode(true));
    return button;
  }
  function build(people){
    if(!Array.isArray(people)||!people.length||people.length>100||new Set(people.map(p=>norm(p.name))).size!==people.length)throw Error('Invalid staff list');
    const block=document.createDocumentFragment();
    for(const p of people){
      if(!p.name||p.name.length>150||typeof p.speciality!=='string')throw Error('Missing staff data');
      const card=document.createElement('article');
      card.className='doctor';
      card.dataset.name=p.name;
      const body=document.createElement('div'),heading=document.createElement('h3');
      const [surname,...rest]=p.name.split(/\s+/);
      heading.append(surname,document.createElement('br'),' '+rest.join(' '));
      body.append(heading);
      for(const field of [p.role||'Ветеринарный врач',p.speciality,p.description]){
        if(!field)continue;
        const line=document.createElement('p');
        line.textContent=field;
        body.append(line);
      }
      body.append(template.querySelector('[data-appointment]').cloneNode(true));
      card.append(portrait(p),body);
      block.append(card);
    }
    const selected=document.activeElement;
    if(host.contains(selected))return;
    host.replaceChildren(block);
  }
  async function refreshTeam(){
    try{
      const result=await get(location.hostname.endsWith('.chatgpt.site')?'/api/team':service,true);
      build(result);
    }catch{
      try{build(await get(sheet,false))}catch{ /* Keep the last complete staff list. */ }
    }
  }
  refreshTeam();
  let checked=Date.now();
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&Date.now()-checked>=300000){checked=Date.now();refreshTeam()}
  });
})();
