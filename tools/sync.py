"""Synchronise public clinic sources into plain HTML, without third-party packages."""
import csv, hashlib, html, io, json, os, re, subprocess, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo
from html import escape as esc

BASE = Path(__file__).resolve().parents[1]
HOST = 'https://vetdapamoga.by/'
FOLDER = '1C8F-9b5lgm8vSXmdD4EqzPn1zxeI5aZy'
STAFF = '1Qs6SAe8xx_aHygrBMANedUYaDKOkMP2r0nHj0ktOpVI'
SHEET = '1zjM52OG5uKWlBHX7Jii0S6R7vWiUf4iet5nFj8vKWqo'
DOC = '1CRLxEDJ8Nrq0594N-qjYQyT7IhCiFVjLTYQfLIwdAoY'
TABLE = 'https://docs.google.com/spreadsheets/d/'
OFFER = 'https://docs.google.com/document/d/' + DOC + '/export?format='
TODAY = datetime.now(ZoneInfo('Europe/Minsk')).strftime('%d.%m.%Y')
CATEGORIES = {
    '49344951': ('konsultacii','Консультации','Консультации ветеринара'),
    '295994884': ('analizy','Лабораторные анализы','Анализы для кошек и собак'),
    '955354986': ('uzi-ekg','УЗИ и ЭКГ','УЗИ и ЭКГ для животных'),
    '1107451888': ('terapiya','Терапия','Ветеринарная терапия'),
    '176562154': ('vakcinaciya','Вакцинация','Вакцинация кошек и собак'),
    '208984300': ('hirurgiya','Хирургия','Ветеринарная хирургия')
}

def get(url):
    return subprocess.check_output(['curl','-fsSL','--proto','=https','--proto-redir','=https',
        '--max-filesize','16000000','--retry','2','--retry-max-time','40',
        '--connect-timeout','10','--max-time','40','-H','Accept-Language: ru,en;q=0.8',url])

def digest(b):
    return hashlib.sha256(b).hexdigest()

def serial(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026')

def normal(s):
    return ' '.join(unicodedata.normalize('NFC',s).casefold().split())

class DriveFiles(HTMLParser):
    def __init__(self):
        super().__init__()
        self.files = {}
        self.current = None
    def handle_starttag(self,tag,attrs):
        attr=dict(attrs)
        ident=attr.get('data-id','')
        if tag=='div' and re.fullmatch('[a-zA-Z0-9_-]{12,100}',ident) and 'data-tooltip' in attr:
            self.current=ident
    def handle_data(self,data):
        if self.current and data.strip():
            key=normal(data)
            self.files.setdefault(key,set()).add(self.current)
            self.current=None

def get_photo(fileid):
    try:
        picture=get('https://drive.google.com/uc?export=download&id='+fileid)
    except subprocess.CalledProcessError:
        picture=get('https://lh3.googleusercontent.com/d/'+fileid+'=w1600')
    if picture.startswith(bytes.fromhex('ffd8ff')) and bytes.fromhex('ffd9') in picture[-200:]:
        ext='jpg'
    elif picture.startswith(bytes.fromhex('89504e470d0a1a0a')) and b'IEND' in picture[-80:]:
        ext='png'
    elif picture[:4]==b'RIFF' and picture[8:12]==b'WEBP':
        ext='webp'
    else:
        raise ValueError('Unsupported photo or Google access screen')
    return 'assets/team/'+digest(picture)[:24]+'.'+ext,picture

def doctors():
    drive=DriveFiles()
    drive.feed(get('https://drive.google.com/drive/folders/'+FOLDER+'?usp=sharing').decode())
    if not drive.files:
        raise ValueError('No Drive index')
    sheet=drive.files.get('врачи на сайт',{STAFF})
    if len(sheet)!=1:
        raise ValueError('Ambiguous team spreadsheet')
    body=get(TABLE+next(iter(sheet))+'/export?format=csv').decode('utf-8-sig')
    rows=csv.DictReader(io.StringIO(body))
    if not {'фио','специализация','наименование фото'}.issubset(map(normal,rows.fieldnames or [])):
        raise ValueError('Unexpected staff columns')
    team=[]
    images={}
    for line in rows:
        row={normal(k):(v or '').strip() for k,v in line.items() if k}
        name=row['фио']
        if not name:continue
        if len(name)>150 or len(row['специализация'])>2000 or len(team)>100 or any(normal(p['name'])==normal(name) for p in team):
            raise ValueError('Check names and team size')
        title=row.get('должность') or 'Ветеринарный врач'
        bio=row.get('описание') or ''
        filename=normal(row['наименование фото'])
        image=''
        if filename:
            ids=drive.files.get(filename,set())
            if len(ids)>1:raise ValueError('Duplicate portrait filename on Drive')
            if ids:
                image,raw=get_photo(next(iter(ids)))
                images[image]=raw
        team.append(dict(name=name,role=title,speciality=row['специализация'],description=bio,image=image))
    if not team:raise ValueError('Empty team')
    for key,raw in images.items():
        Path(key).parent.mkdir(exist_ok=True)
        Path(key).write_bytes(raw)
    for f in Path('assets/team').glob('*'):
        if re.fullmatch('[0-9a-f]{24}[.](jpg|png|webp)',f.name) and str(f) not in images:f.unlink()
    return team

def doctor_html(person):
    name,role,speciality,bio,image=(esc(person[k]) for k in ('name','role','speciality','description','image'))
    portrait='<div class="placeholder"><img alt="" src="assets/paw.svg"></div>'
    if image:
        portrait=f'<button class="photo" aria-label="Увеличить фото — {name}" aria-haspopup="dialog"><img src="{image}" alt="{name}" width="1024" height="1536" loading="lazy"><svg class="icon"><use href="#i-zoom"/></svg></button>'
    details=''.join(f'<p>{txt}</p>' for txt in [role,speciality,bio] if txt)
    return f'''<article class="doctor" data-name="{name}">{portrait}
        <div><h3>{name.replace(' ','<br> ',1)}</h3>{details}
        <button data-appointment class="text-link" aria-haspopup="dialog">Записаться к врачу</button></div></article>'''

def contract(info):
    body=get(OFFER+'txt')
    if '591041810' not in body.decode('utf-8-sig') or len(body)<10000:
        raise ValueError('Unrecognised contract')
    if info.get('doc')!=digest(body) or not Path('dogovor.pdf').exists():
        pdf=get(OFFER+'pdf')
        if not pdf.startswith(b'%PDF-') or b'%%EOF' not in pdf[-100:] or len(pdf)<20000:
            raise ValueError('Invalid PDF')
        Path('dogovor.pdf').write_bytes(pdf)
        info.update(doc=digest(body),offer_date=TODAY)

def grid_prices(source):
    return json.loads(subprocess.check_output(['node','tools/prices.cjs'],input=json.dumps(source).encode()))

def price_data():
    def download(id):
        return get(TABLE+SHEET+'/export?format=csv&gid='+id).decode('utf-8-sig')
    with ThreadPoolExecutor(4) as pool:
        return grid_prices(dict(zip(CATEGORIES,pool.map(download,CATEGORIES))))

def structured(team):
    return {'@context':'https://schema.org','@type':['VeterinaryCare','LocalBusiness'],'@id':HOST+'#clinic',
        'url':HOST,'name':'Мокрый Нос','legalName':'ООО «Ветеринарная клиника „Мокрый Нос“»','taxID':'591041810',
        'telephone':'+375339133911','currenciesAccepted':'BYN','image':HOST+'assets/spaniel.webp','logo':HOST+'assets/paw.svg',
        'areaServed':{'@type':'City','name':'Гродно'},'geo':{'@type':'GeoCoordinates','latitude':53.673076,'longitude':23.892680},
        'sameAs':['https://www.instagram.com/mokryj.nos/','https://yandex.by/maps/org/mokry_nos/68839512439/'],'hasMap':'https://yandex.by/maps/org/mokry_nos/68839512439/',
        'address':{'@type':'PostalAddress','addressCountry':'BY','addressLocality':'Гродно','postalCode':'230013','streetAddress':'пр-т Космонавтов 100/111, каб. 113'},
        'openingHoursSpecification':[{'@type':'OpeningHoursSpecification','dayOfWeek':days,'opens':'12:00','closes':end} for days,end in
            [(['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],'21:00'),(['Sunday'],'17:00')]],
        'employee':[{'@type':'Person','name':p['name'],'jobTitle':p['role'],'description':p['speciality'],**({'image':HOST+p['image']} if p['image'] else {})} for p in team],
        'hasOfferCatalog':{'@type':'OfferCatalog','name':'Услуги и цены','url':HOST+'uslugi/',
            'itemListElement':[{'@type':'OfferCatalog','name':v[1],'url':HOST+'uslugi/'+v[0]+'/'} for v in CATEGORIES.values()]+[{"@type":"OfferCatalog","name":v[0],"url":HOST+"uslugi/"+k+"/"} for k,v in TOPICS.items()]}}

BYN='<svg class="byn" viewBox="0 0 102 117" role="img" aria-label="белорусских рублей" fill="currentColor"><path fill-rule="evenodd" d="M13 0H90V14H29V50H59Q102 50 102 83Q102 117 62 117H13V90H0V76H13ZM29 63V76H58V90H29V104H61Q85 104 85 83Q85 63 59 63Z"/></svg>'
def group_html(g):
    notes=''.join('<p class="detail-note">'+esc(note)+'</p>' for note in g['notes'])
    lines=''.join('<div class="price-line"><span class="price-name">'+esc(item['name'])+'</span><strong>'+esc(item['cost']).replace('р.',BYN)+'</strong></div>' for item in g['items'])
    return '<section class="price-group"><h3>'+esc(g['title'])+'</h3>' + notes + '<div class="columns"><span>Процедура</span><span>Цена, BYN</span></div>'+lines+'</section>'

# Each specialty combines the relevant rows of the existing price sheets.
TOPICS={
    'kardiolog':('Ветеринарный кардиолог','кардиолог',
        'Приём кардиолога, УЗИ сердца и ЭКГ для кошек и собак. Цены на обследования и запись в клинику «Мокрый Нос» в Гродно.',
        'Если у вас есть направление, при записи прочитайте название исследования. В прайсе отдельно указаны скрининговое и полное УЗИ сердца, а для ЭКГ есть варианты с заключением и без него. На приём возьмите предыдущие заключения.'),
    'sterilizaciya':('Стерилизация и кастрация кошек и собак','хирург',
        'Цены на стерилизацию кошки и собаки, кастрацию кота и кобеля в Гродно. Что входит в стоимость операции в клинике «Мокрый Нос».',
        'Стоимость стерилизации кошки ищите в разделе «Кастрации · самки» по названию «овариогистероэктомия». Для собаки выберите строку по весу. Для животных с крипторхизмом действуют отдельные расценки. Обратите внимание, в каких разделах учтена анестезия.'),
    'stomatolog':('Ветеринарный стоматолог','стоматолог',
        'Стоматология для собак и кошек в Гродно. Осмотр, ультразвуковая чистка и удаление зубов в клинике «Мокрый Нос». Цены и запись.',
        'Цена ультразвуковой чистки указана за один зуб. Полировка эмали идёт отдельной строкой. Для удаления нескольких зубов в прайсе есть отдельные тарифы, которые зависят от сложности процедуры и веса питомца.'),
    'oftalmolog':('Ветеринарный офтальмолог','офтальмолог',
        'Приём офтальмолога для кошек и собак в Гродно, УЗИ глаза и операции на веках. Цены и запись в ветклинику «Мокрый Нос».',
        'Здесь собраны цены на приём, УЗИ глаза и операции. В названии процедуры указано, когда стоимость рассчитана за один глаз или одно веко. Если вы уже проходили обследование, возьмите с собой его результаты.'),
    'ortoped':('Ветеринарный ортопед','ортопед',
        'Приём ортопеда для кошек и собак в Гродно. Стоимость консультации, наложения шины и ортопедических операций в клинике «Мокрый Нос».',
        'Снимки и заключения из другой клиники можно взять на приём. В разделе операций указаны диапазоны цен. При обсуждении стоимости с хирургом уточните, сколько дополнительно будут стоить анестезия, препараты и материалы.')
}
GUIDES={
    'konsultacii':('Приём ветеринара для кошек и собак. Выберите первичный или повторный визит. Для узких специалистов есть отдельные тарифы. При записи назовите врача, если хотите попасть к нему.',''),
    'analizy':('Клинический анализ крови, биохимия, анализы мочи и кала для кошек и собак. Если у вас есть направление, назовите исследование при записи и уточните, как подготовить питомца.','лабораторн'),
    'uzi-ekg':('УЗИ брюшной полости, отдельных органов и сердца у кошек и собак. Уточните при записи, какой вид исследования указан в направлении и нужно ли письменное заключение.','узи'),
    'terapiya':('Инъекции, взятие крови и гигиенические процедуры для кошек и собак. Перед визитом уточните, какие препараты и материалы оплачиваются отдельно.',''),
    'vakcinaciya':('Прививки от бешенства и комплексные вакцины для кошек и собак. Позвоните перед визитом, чтобы уточнить наличие вакцины. Возьмите ветеринарный паспорт питомца, если он есть.',''),
    'hirurgiya':('Операции для кошек и собак в Гродно. Условия оплаты анестезии, препаратов и расходных материалов различаются. Проверьте примечание к нужному разделу.','хирург'),
    '':('Выберите раздел или введите название процедуры. В прайсе ветеринарной клиники «Мокрый Нос» можно найти стоимость приёма, диагностики, прививок и операций для кошек и собак.','')
}

def catalog(table,date,team,info):
    paths=['']
    labels={v[0]:v[1] for v in CATEGORIES.values()}
    labels.update({s:v[0] for s,v in TOPICS.items()})
    for key in [None,*CATEGORIES,*TOPICS]:
        topic=key if key in TOPICS else ''
        slug=topic or (CATEGORIES[key][0] if key else '')
        here='uslugi/'+(slug+'/' if slug else '')
        paths.append(here)
        root='../../' if key else '../'
        if topic:
            title,pattern,description,intro=TOPICS[topic]
        else:
            title=CATEGORIES[key][2] if key else 'Цены на ветеринарные услуги'
            intro,pattern=GUIDES[slug]
            description=intro.split('.')[0]+'. Цены и запись в клинику «Мокрый Нос», Гродно, пр-т Космонавтов, 100/111.' if key else 'Прайс ветеринарной клиники «Мокрый Нос» в Гродно. Стоимость приёма, анализов, УЗИ, вакцинации и операций. Запись по телефону +375 33 913-39-11.'
        title+=' в Гродно'
        names=[esc(d['name']) for d in team if pattern and pattern in normal(d['speciality'])]
        staff=('<p class="specialists"><strong>Врачи этого направления</strong><br>'+'<br>'.join(names)+'<br>Время приёма уточните по телефону.</p>') if names else ''
        crumbs=[('Главная',''),('Услуги и цены','uslugi/')]
        if key:crumbs.append((labels[slug],here))
        trail=' / '.join(f'<a href="{root+path}">{label}</a>' if path!=here else label for label,path in crumbs)
        selected=[key] if key and not topic else list(CATEGORIES)
        content=headings=''
        offers=[]
        for i in selected:
            groups=table[i]['topics'][topic] if topic else table[i]['groups']
            if not groups:continue
            category,label,_=CATEGORIES[i]
            if not key or topic:headings+=f'<a href="#c{i}">{label}</a>'
            link=f'<a href="{root}uslugi/{category}/">{label}</a>' if not key else label
            content+=f'<article id="c{i}" data-gid="{i}" data-topic="{topic}"><h2>{link}</h2>'
            source=f'<a class="source" href="{TABLE+SHEET}/edit#gid={i}" target="_blank" rel="noopener noreferrer">Проверить в Google Таблицах</a>'
            content+=''.join(group_html(g) for g in groups)+source+'</article>'
            if key:
                for g in groups:
                    for row in g['items']:
                        price=re.fullmatch(r'(\d+(?:[.,]\d+)?)\s*р\.',row['cost'])
                        if price:
                            offers.append({'@type':'Offer','name':row['name'],'priceCurrency':'BYN','price':price[1].replace(',','.'),'url':HOST+here+'#c'+i,**({'description':' '.join(g['notes'])} if g['notes'] else {})})
        if not content:content='<p>Уточните стоимость по телефону клиники.</p>'
        if key and not topic:
            headings=''.join(f'<a href="../{t}/">{v[0]}</a>' for t,v in TOPICS.items() if table[key]['topics'][t])
        related=''.join(f'<a href="{root}uslugi/{s}/">{label}</a>' for s,label in labels.items() if s!=slug)
        node={'@type':'Service' if key else 'OfferCatalog','url':HOST+here,'name':title,'description':description}
        if key:
            node.update(provider={'@id':HOST+'#clinic'},areaServed={'@type':'City','name':'Гродно'})
            if offers:node['offers']=offers
        else:node['itemListElement']=structured(team)['hasOfferCatalog']['itemListElement']
        clinic=structured(team)
        for field in ('employee','hasOfferCatalog'):clinic.pop(field)
        clinic.pop('@context')
        micro=serial({'@context':'https://schema.org','@graph':[clinic,node,{'@type':'BreadcrumbList','itemListElement':[
            {'@type':'ListItem','position':j,'name':label,'item':HOST+path} for j,(label,path) in enumerate(crumbs,1)]}]})
        p=Path(here)
        p.mkdir(exist_ok=True,parents=True)
        (p/'index.html').write_text(f'''<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}{' — цены' if key else ''} | Мокрый Нос</title>
<meta name="description" content="{description}">
<meta property="og:title" content="{title} | Мокрый Нос"><meta property="og:url" content="{HOST+here}">
<meta property="og:type" content="website"><meta property="og:description" content="{description}"><meta property="og:image" content="{HOST}assets/preview-paw.png"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="800"><meta property="og:image:height" content="800"><meta property="og:image:alt" content="Фирменная лапа клиники Мокрый Нос">
<link rel="canonical" href="{HOST+here}"><link rel="icon" href="{root}assets/paw.svg">
<link rel="stylesheet" href="{root}site.css?v=13"><script type="application/ld+json">{micro}</script>
<script defer src="{root}price-core.js?v=11"></script><script defer src="{root}vision.js?v=12"></script><script defer src="{root}catalog.js?v=11"></script></head>
<body class="catalog"><header><a class="brand social-logo" href="https://www.instagram.com/mokryj.nos/" target="_blank" rel="noopener noreferrer" aria-label="Мокрый Нос в Instagram, открыть в новой вкладке" title="Мокрый Нос в Instagram"><span class="paw-frame"><img src="{root}assets/paw.svg?v=2" width="50" height="50" alt=""><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4.5"/><circle cx="17.7" cy="6.4" r="1"/></svg></span>Мокрый Нос</a><a class="text-link" href="{root}">На главную</a><a href="tel:+375339133911">+375 33 913-39-11</a></header>
<main><div class="crumbs" aria-label="Путь по сайту">{trail}</div>
<h1>{title}</h1>
<a class="text-link" href="#visit">О приёме и записи ↓</a>
<h2 class="price-banner" id="price-start">Услуги и цены</h2>
<div class="filters" hidden><label class="search"><input type="search" aria-label="Поиск по прайсу" placeholder="Найти услугу"></label></div>
<div class="catalog-links">{headings}</div>
<p role="status" hidden>Ничего не найдено. Попробуйте другое название.</p>{content}
<p>Цены в белорусских рублях. <span id="saved">Копия от {date}.</span> Итоговая стоимость зависит от процедур и расходных материалов.</p>
<button id="print-price" hidden class="text-link" type="button">Распечатать прайс</button>
<h2 id="visit">О приёме и записи</h2><p class="service-intro">{intro}</p>{staff}
<div class="visit"><a href="tel:+375339133911" class="pill main-button">Позвонить в клинику</a>
<div><a class="text-link" href="{root}#contacts">Гродно, пр-т Космонавтов, 100/111, каб. 113</a><br>Пн–Сб 12:00–21:00 · Вс 12:00–17:00</div></div>
<a class="text-link" href="#price-start">К ценам ↑</a>
<div class="directions">{related}</div></main></body></html>''')
    changes=info.setdefault('pages',{})
    for path in paths:
        checksum=digest((Path(path)/'index.html').read_bytes())
        if changes.get(path,{}).get('hash')!=checksum:
            changes[path]={'hash':checksum,'modified':datetime.strptime(TODAY,'%d.%m.%Y').date().isoformat()}
    Path('sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join('<url><loc>'+HOST+p+ '</loc><lastmod>'+changes[p]['modified']+'</lastmod></url>\n' for p in paths)+'</urlset>\n')

def main():
    os.chdir(BASE)
    Path('.sync-complete').unlink(missing_ok=True)
    state=Path('tools/state.json')
    info=json.loads(state.read_text()) if state.exists() else {}
    html=Path('index.html').read_text()
    old=json.loads(Path('prices.json').read_text())
    errors=[]
    with ThreadPoolExecutor(3) as pool:
        pending={k:pool.submit(fn) for k,fn in [('prices',price_data),('doctors',doctors),('offer',lambda:contract(info))]}
        try:
            table=pending['prices'].result()
            data={k:v['grid'] for k,v in table.items()}
            if data!=old or not info.get('prices_date'):info['prices_date']=TODAY
        except Exception as e:
            errors.append(('prices',e))
            table,data=grid_prices(old),old
        try:
            team=pending['doctors'].result()
        except Exception as e:
            errors.append(('doctors',e))
            team=json.loads(Path('team.json').read_text())
        try:pending['offer'].result()
        except Exception as e:errors.append(('offer',e))
    date=info['prices_date']
    def replace(pattern,value):
        nonlocal html
        html,n=re.subn(pattern,lambda m:value,html,flags=re.S)
        if n!=1:raise RuntimeError('Missing HTML marker: '+pattern)
    replace('<!--team-->.*?<!--/team-->','<!--team-->\n      '+'\n      '.join(map(doctor_html,team))+'\n    <!--/team-->')
    replace('<script type="application/json" id="price-data".*?</script>',f'<script type="application/json" id="price-data" data-date="{date}">'+serial(data)+'</script>')
    replace('<script type="application/ld\\+json" id="clinic-schema">.*?</script>','<script type="application/ld+json" id="clinic-schema">'+serial(structured(team))+'</script>')
    for p,d in [(Path('prices.json'),data),(Path('team.json'),team)]:
        p.write_text(json.dumps(d,ensure_ascii=False,indent=1)+'\n')
    Path('index.html').write_text(html)
    catalog(table,date,team,info)
    state.write_text(json.dumps(info,ensure_ascii=False,indent=1)+'\n')
    print(sum(g['count'] for g in table.values()),'price entries,',len(team),'doctors,',sum(bool(d['image']) for d in team),'portraits')
    for name,e in errors:print('Source unavailable. Kept saved version:',name,type(e).__name__,file=sys.stderr)
    Path('.sync-complete').touch()
    return bool(errors)

if __name__=='__main__':sys.exit(main())
