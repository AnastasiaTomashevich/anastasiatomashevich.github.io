'use strict';
const normalize=text=>text.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]+/g,' ').trim();
const keywords=value=>normalize(value).split(/\s+/).filter(Boolean).map(token=>{
  if(token.startsWith('привив'))return 'вакцинац';
  if(token.startsWith('стерилизац'))return 'оварио';
  if(token.startsWith('кардиолог'))return 'кардиолог';
  if(/^(кошк|кошек|кошеч)/.test(token))return 'кош';
  if(token.startsWith('привить'))return 'вакцинац';
  if(token.startsWith('собак'))return 'собак';
  return token;
});
const rubles=value=>value.toLowerCase()==='отсутствует'?'Нет в наличии':value.replace(/(\d)\s*-\s*(\d)/g,'$1–$2').replace(/(\*?)$/,'\u00a0р.$1');

function parseCSV(data,keep=false){
  const grid=[];
  let quoted=false,cell='',line=[];
  for(let i=0;i<data.length;i++){
    const c=data[i];
    if(c==='"'){
      if(quoted && data[i+1]==='"'){cell+='"';i++}
      else quoted=!quoted;
    }else if(!quoted && (c===',' || c==='\n' || c==='\r')){
      if(keep||cell.trim())line.push(cell.trim());
      cell='';
      if(c!==','){
        if(line.some(Boolean))grid.push(line);
        line=[];
      }
    }else cell+=c;
  }
  if(keep||cell.trim())line.push(cell.trim());
  if(line.some(Boolean))grid.push(line);
  if(quoted)throw Error('Incomplete file');
  return grid;
}

function clean(s){
  return s.replace(/\s+/g,' ').replace(/\s+([,)])/g,'$1').replace(/\(\s+/g,'(')
    .replaceAll('расхродн','расходн').replaceAll('препатар','препарат').replaceAll('расчитыва','рассчитыва')
    .replaceAll('услових','условиях').replace('сопроводиельных','сопроводительных')
    .replace('наличи врача','наличии врача').replace('хиругии','хирургии')
    .replaceAll('пациет ','пациент ').replace('Вскратие','Вскрытие').replace('Катереризация','Катетеризация')
    .replace(/прием/gi,m=>m.replace('е','ё'))
    .replace('Приёмы, Консультации','Приёмы и консультации').replace(/Узи /g,'УЗИ ')
    .replace('УЗИ сердца скрининг','Скрининговое УЗИ сердца').replace('УЗИ сердца полное','Полное УЗИ сердца')
    .replace('Вакцинация бешенство','Вакцинация от бешенства')
    .replace('суд, возмещение ущерба в страховом случае)','суд или возмещения ущерба в страховом случае').trim();
}

function groupPrices(data){
  const groups=[];
  let group, parent='', commonNotes=[];
  for(const cells of data){
    const first=clean(cells[0]),last=clean(cells.at(-1));
    if(/^Наименование манипуляции/i.test(first))continue;
    if(cells.length===2 && /^\d+(\.\d+)?$/.test(first)){
      if(first==='1'){parent=last;continue}
      const child=first==='1.1'||first==='1.2';
      group={title:child?parent+' · '+last.toLowerCase():last,notes:child?[...commonNotes]:[],items:[]};
      groups.push(group);
      if(first!=='1.1')parent='';
    }else if(cells.length===1){
      const note=/^(?:\(|\*|в стоимость|стоимость|проводятся|без учета)/i.test(first);
      if(note && group){
        const text=first.replace(/^\((.*)\)$/,'$1').replace(/:$/,'').replace(/^\*\s*/,'* ');
        const tidy=text[0].toUpperCase()+text.slice(1);
        if(parent)commonNotes.push(tidy);
        else if(!group.notes.includes(tidy))group.notes.push(tidy);
      }else{
        const dental=/^(ОДИНОЧНОЕ|ГРУППОВОЕ)/.test(first);
        const title=dental?'Стоматология · '+first.toLowerCase().replace(/:$/,''):first;
        let notes=[];
        if(dental || first==='Исследования ВетЮнион')notes=[...(group?.notes||[])];
        group={title,notes,items:[]};
        groups.push(group);
      }
    }else if(cells.length===2 && group && /^(?:[\d ,.\-–]+\*?|отсутствует)$/i.test(last)){
      group.items.push({name:first,cost:rubles(last),index:normalize(group.title+' '+first)});
    }else throw Error('New price format');
  }
  const nonempty=groups.filter(g=>g.items.length);
  if(!nonempty.length)throw Error('Empty sheet');
  return nonempty;
}

if(typeof module!=='undefined')module.exports={parseCSV,groupPrices,normalize,keywords};

// Shared by the static publisher and the live price refresh.
function topicGroups(groups,topic){
  if(!topic)return groups;
  const include={
    kardiolog:(g,n)=>/кардиолог|узи сердца|^экг /.test(n),
    sterilizaciya:(g,n)=>g.startsWith('кастрац')||/^кастрация (кота|кобеля)|^оварио/.test(n),
    stomatolog:g=>g.startsWith('стоматолог'),
    oftalmolog:(g,n)=>g.startsWith('офтальмолог')||/офтальмолог|узи глаза/.test(n),
    ortoped:(g,n)=>g.startsWith('ортопед')||n.includes('ортопед')
  }[topic];
  return groups.map(g=>({...g,items:g.items.filter(row=>include(normalize(g.title),normalize(row.name)))})).filter(g=>g.items.length);
}
if(typeof module!=='undefined')module.exports.topicGroups=topicGroups;

function priceAmount(cost){
  const result=document.createElement('strong');
  const parts=cost.split('р.');
  result.textContent=parts[0];
  if(parts.length>1){
    result.insertAdjacentHTML('beforeend','<svg class="byn" viewBox="0 0 102 117" role="img" aria-label="белорусских рублей" fill="currentColor"><path fill-rule="evenodd" d="M13 0H90V14H29V50H59Q102 50 102 83Q102 117 62 117H13V90H0V76H13ZM29 63V76H58V90H29V104H61Q85 104 85 83Q85 63 59 63Z"/></svg>');
    result.append(parts[1]);
  }
  return result;
}
