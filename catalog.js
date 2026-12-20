'use strict';
const fields=document.querySelector('.filters');
fields.hidden=false;
const printPrice=document.querySelector('#print-price');
printPrice.hidden=false;
printPrice.onclick=()=>window.print();
const normalizeText=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]+/g,' ').trim();
fields.querySelector('input').addEventListener('input',event=>{
  const words=keywords(event.target.value);
  for(const block of document.querySelectorAll('article')){
    for(const group of block.querySelectorAll('.price-group')){
      const title=block.querySelector('h2').textContent+' '+group.querySelector('h3').textContent+' ';
      for(const row of group.querySelectorAll('.price-line')){
        const value=normalizeText(title+row.querySelector('span').textContent);
        row.hidden=!words.every(word=>value.includes(word));
      }
      group.hidden=!group.querySelector('.price-line:not([hidden])');
    }
    block.hidden=!block.querySelector('.price-group:not([hidden])');
  }
  document.querySelector('[role=status]').hidden=!!document.querySelector('article:not([hidden])');
});

// Deep links remain useful for search engines, printing and visits without scripts.
const parts=[...document.querySelectorAll('article[data-gid]')];
async function reprice(article){
  const c=new AbortController(),timeout=setTimeout(()=>c.abort(),12000);
  try{
    const url='https://docs.google.com/spreadsheets/d/1zjM52OG5uKWlBHX7Jii0S6R7vWiUf4iet5nFj8vKWqo/export?format=csv&gid='+article.dataset.gid;
    const r=await fetch(url,{referrerPolicy:'no-referrer',credentials:'omit',signal:c.signal});
    if(!r.ok)throw Error('Price source unavailable');
    const groups=topicGroups(groupPrices(parseCSV(await r.text())),article.dataset.topic);
    if(groups.reduce((sum,g)=>sum+g.items.length,0)<(article.dataset.topic?1:3))throw Error('Incomplete file');
    const el=(tag,text,cls='')=>{
      const node=document.createElement(tag);node.textContent=text;node.className=cls;return node;
    };
    const list=document.createDocumentFragment();
    for(const g of groups){
      const section=el('section','','price-group');
      section.append(el('h3',g.title));
      for(const note of g.notes)section.append(el('p',note,'detail-note'));
      const columns=el('div','','columns');
      columns.append(el('span','Процедура'),el('span','Цена, BYN'));
      section.append(columns);
      for(const item of g.items){
        const line=el('div','','price-line');
        line.append(el('span',item.name,'price-name'),priceAmount(item.cost));
        section.append(line);
      }
      list.append(section);
    }
    article.querySelectorAll('.price-group').forEach(group=>group.remove());
    article.querySelector('.source').before(list);
    fields.querySelector('input').dispatchEvent(new Event('input'));
  }finally{clearTimeout(timeout)}
}
Promise.allSettled(parts.map(reprice)).then(results=>{
  const saved=document.querySelector('#saved');
  if(results.every(r=>r.status==='fulfilled'))saved.textContent='Данные из таблицы клиники.';
  else if(results.some(r=>r.status==='fulfilled'))saved.textContent='Для части разделов показана сохранённая копия.';
});
