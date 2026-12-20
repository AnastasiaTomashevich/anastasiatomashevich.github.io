'use strict';
const fields=document.querySelector('.filters');
fields.hidden=false;
fields.querySelector('button').onclick=()=>window.print();
const normalizeText=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]+/g,' ').trim();
fields.querySelector('input').addEventListener('input',event=>{
  const words=normalizeText(event.target.value).replace(/привив[а-я]*/g,'вакцинац').split(' ');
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
