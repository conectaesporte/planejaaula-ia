const categories = {
  "cursos": "Cursos e formações",
  "vagas": "Vagas de emprego",
  "concursos": "Concursos e seleções",
  "noticias": "Notícias e avisos",
  "dicas": "Dicas e materiais"
};
const screen = document.getElementById('descobrir');
const results = screen.querySelector('[data-discover-results]');
const status = screen.querySelector('[data-discover-status]');
const filters = [...screen.querySelectorAll('select')];
const [category, region, availability] = filters;
const catalog = new URL('../oportunidades.json', import.meta.url);
const automaticCatalog = 'https://raw.githubusercontent.com/conectaesporte/planejaaula-ia/oportunidades-publicas/oportunidades-automaticas.json';
const fallbackRecords = [
  {
    "id": "avamec-catalogo",
    "title": "Catálogo de cursos para professores",
    "category": "cursos",
    "region": "On-line",
    "source": "AVAMEC · Ministério da Educação",
    "url": "https://avamec.mec.gov.br/",
    "summary": "Explore formações por tema e confira as condições de inscrição de cada curso.",
    "kind": "catalogo"
  },
  {
    "id": "mec-avisos",
    "title": "Notícias e comunicados do Ministério da Educação",
    "category": "noticias",
    "region": "Brasil",
    "source": "Ministério da Educação",
    "url": "https://www.gov.br/mec/pt-br/assuntos/noticias",
    "summary": "Acompanhe publicações oficiais sobre educação e formação.",
    "kind": "catalogo"
  },
  {
    "id": "seduc-ce-portal",
    "title": "Comunicados e seleções da rede estadual do Ceará",
    "category": "concursos",
    "region": "Ceará",
    "source": "Seduc Ceará",
    "url": "https://www.seduc.ce.gov.br/",
    "summary": "Consulte as publicações da Secretaria e verifique os prazos nos editais.",
    "kind": "catalogo"
  },
  {
    "id": "ref-0",
    "title": "Consultar Aprenda Mais",
    "category": "cursos",
    "region": "On-line",
    "source": "Aprenda Mais",
    "url": "https://aprendamais.mec.gov.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-1",
    "title": "Consultar Escola Virtual de Governo",
    "category": "cursos",
    "region": "On-line",
    "source": "Escola Virtual de Governo",
    "url": "https://www.escolavirtual.gov.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-2",
    "title": "Consultar CAPES",
    "category": "noticias",
    "region": "Brasil",
    "source": "CAPES",
    "url": "https://www.gov.br/capes/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-3",
    "title": "Consultar INEP",
    "category": "noticias",
    "region": "Brasil",
    "source": "INEP",
    "url": "https://www.gov.br/inep/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-4",
    "title": "Consultar FNDE",
    "category": "noticias",
    "region": "Brasil",
    "source": "FNDE",
    "url": "https://www.gov.br/fnde/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-5",
    "title": "Consultar IFCE",
    "category": "cursos",
    "region": "Ceará",
    "source": "IFCE",
    "url": "https://portal.ifce.edu.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-6",
    "title": "Consultar UFC",
    "category": "cursos",
    "region": "Ceará",
    "source": "UFC",
    "url": "https://www.ufc.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-7",
    "title": "Consultar UECE",
    "category": "cursos",
    "region": "Ceará",
    "source": "UECE",
    "url": "https://www.uece.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-8",
    "title": "Consultar CEV/UECE",
    "category": "concursos",
    "region": "Ceará",
    "source": "CEV/UECE",
    "url": "https://www.cev.uece.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-9",
    "title": "Consultar UNILAB",
    "category": "cursos",
    "region": "Ceará",
    "source": "UNILAB",
    "url": "https://unilab.edu.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-10",
    "title": "Consultar FUNCAP",
    "category": "noticias",
    "region": "Ceará",
    "source": "FUNCAP",
    "url": "https://www.funcap.ce.gov.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-11",
    "title": "Consultar eduCAPES",
    "category": "dicas",
    "region": "On-line",
    "source": "eduCAPES",
    "url": "https://educapes.capes.gov.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  },
  {
    "id": "ref-12",
    "title": "Consultar Diário Oficial da União",
    "category": "concursos",
    "region": "Brasil",
    "source": "Diário Oficial da União",
    "url": "https://www.in.gov.br/",
    "summary": "Acesse a instituição para consultar informações, condições e prazos diretamente na origem.",
    "kind": "catalogo"
  }
];
let records = fallbackRecords;
let loaded = true;
let loading = false;
const icons = { '':'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',cursos:'M2 9l10-5 10 5-10 5z M6 11v6l6 3 6-3v-6',vagas:'M3 7h18v14H3z M8 7V3h8v4 M3 13h18',concursos:'M6 4h12v17H6z M9 3h6v4H9z M9 12h6 M9 16h6',noticias:'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',dicas:'M3 5h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 7v15'};
const shortLabels = {'':'Todas',cursos:'Cursos',vagas:'Vagas',concursos:'Concursos',noticias:'Notícias',dicas:'Materiais'};
function categoryIcon(key) {
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.6');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('stroke-linecap','round');svg.setAttribute('aria-hidden','true');
 const path=document.createElementNS(ns,'path');path.setAttribute('d',icons[key]);svg.append(path);return svg;
}
let favorites = new Set();
try { favorites = new Set(JSON.parse((window.RedeProfDados?.get||(()=>null))('redeprof-discover-favorites') || '[]')); } catch {}
let onlyFavorites = false;
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const toolbar = document.createElement('div');
toolbar.className = 'pa-discover-toolbar';
const search = document.createElement('input');
search.type = 'search';
search.placeholder = 'Buscar oportunidades';
search.setAttribute('aria-label','Buscar oportunidades');
const saved = document.createElement('button');
saved.type = 'button';
saved.textContent = '☆ Favoritos';
saved.setAttribute('aria-pressed','false');
toolbar.append(search,saved);
screen.querySelector('.pa-discover-filters').before(toolbar);
const chips = document.createElement('div');
chips.className = 'pa-discover-chips';
chips.setAttribute('aria-label','Categorias');
for (const [key,label] of [['','Todas'],...Object.entries(categories)]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.category = key;
  button.append(categoryIcon(key),document.createTextNode(shortLabels[key]));
  button.setAttribute('aria-label',label);
  button.addEventListener('click',()=>{category.value=key;render();});
  chips.append(button);
}
toolbar.after(chips);
let preferences={region:'',categories:[]};
try {const p=JSON.parse((window.RedeProfDados?.get||(()=>null))('redeprof-discover-interests')||'null');if(p&&Array.isArray(p.categories))preferences=p;}catch{}
const preferencePanel=document.createElement('details');
preferencePanel.className='pa-discover-more pa-discover-preferences';
const preferenceSummary=document.createElement('summary');
preferenceSummary.textContent='Personalizar recomendações';
const preferenceBody=document.createElement('div');
const regionLabel=document.createElement('label');
regionLabel.textContent='Minha região';
const preferredRegion=document.createElement('select');
for(const value of ['', 'Ceará','Brasil','On-line']){
 const option=document.createElement('option');option.value=value;option.textContent=value||'Todas as regiões';preferredRegion.append(option);
}
preferredRegion.value=preferences.region||'';
regionLabel.append(preferredRegion);preferenceBody.append(regionLabel);
const interestTitle=document.createElement('p');interestTitle.textContent='Meus interesses';preferenceBody.append(interestTitle);
const interestGrid=document.createElement('div');interestGrid.className='pa-discover-interests';
function savePreferences(){
 preferences={region:preferredRegion.value,categories:[...interestGrid.querySelectorAll('input:checked')].map(x=>x.value)};
 try{(window.RedeProfDados?.set||(()=>{}))('redeprof-discover-interests',JSON.stringify(preferences));}catch{}
 render();
}
for(const [key,label] of Object.entries(categories)){
 const l=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.value=key;input.checked=preferences.categories.includes(key);input.addEventListener('change',savePreferences);l.append(input,document.createTextNode(label));interestGrid.append(l);
}
preferredRegion.addEventListener('change',savePreferences);
preferenceBody.append(interestGrid);
const explanation=document.createElement('small');explanation.textContent='As preferências priorizam resultados, sem ocultar outras oportunidades. Salvas neste dispositivo.';preferenceBody.append(explanation);
preferencePanel.append(preferenceSummary,preferenceBody);chips.after(preferencePanel);
const profileHint=document.createElement('p');
profileHint.className='pa-discover-profile-hint';
preferenceBody.prepend(profileHint);
function profileSubject(){
 try{return (window.RedeProfDados?.get||(()=>null))('planejaaula-teste212-perfil-v1')||'';}catch{return '';}
}
function preferenceScore(item){
 const subject=normalize(profileSubject()).trim();
 const tags=Array.isArray(item.subjects)?item.subjects:[];
 const match=subject && (tags.some(t=>normalize(t)===subject)||normalize(item.title+' '+(item.summary||'')).includes(subject));
 return (match?4:0)+(preferences.categories.includes(item.category)?2:0)+(preferences.region&&preferences.region===item.region?1:0);
}

const filterPanel = screen.querySelector('.pa-discover-filters');
category.closest('label').hidden = true;
const details = document.createElement('details');
details.className='pa-discover-more';
const summary=document.createElement('summary');
summary.textContent='Filtros: região e situação';
filterPanel.before(details);details.append(summary,filterPanel);
const notice=screen.querySelector('a[href="./direitos-autorais.html"]')?.closest('p');
if(notice){notice.classList.add('pa-discover-legal');screen.append(notice);}

search.addEventListener('input',render);
saved.addEventListener('click',()=>{onlyFavorites=!onlyFavorites;saved.setAttribute('aria-pressed',String(onlyFavorites));render();});

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  return Number.isNaN(Date.parse(value)) ? '' : value;
}

function today() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const component = type => parts.find(part => part.type === type).value;
  return [component('year'), component('month'), component('day')].join('-');
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function render() {
  if (!loaded) return;
  const current = today();
  const subject=profileSubject();
  profileHint.textContent=subject?'Componente do perfil: '+subject+'. Quando houver conteúdo específico, ele terá prioridade.':'Cadastre seu componente curricular no perfil para receber recomendações específicas.';
  for (const button of chips.children) button.setAttribute('aria-pressed',String(button.dataset.category===category.value));
  saved.textContent = (onlyFavorites?'★':'☆')+' '+favorites.size;
  saved.setAttribute('aria-label','Favoritos ('+favorites.size+')');
  const selected = records.filter(item => {
    if (onlyFavorites && !favorites.has(item.url)) return false;
    const query = normalize(search.value).trim();
    if (query && !query.split(/\s+/).every(word=>normalize([item.title,item.source,item.summary,item.region,categories[item.category]].join(' ')).includes(word))) return false;
    if (category.value && item.category !== category.value) return false;
    if (region.value && item.region !== region.value) return false;
    const deadline = date(item.deadline);
    const expired = deadline && deadline < current;
    if (availability.value === 'encerradas') return expired;
    if (expired) return false;
    return availability.value !== 'abertas' || Boolean(deadline && item.kind !== 'catalogo');
  });
  selected.sort((a,b)=>preferenceScore(b)-preferenceScore(a) || (b.checked || b.found || '').localeCompare(a.checked || a.found || ''));
  results.replaceChildren();
  status.textContent = selected.length ? selected.length + (selected.length === 1 ? ' resultado' : ' resultados') :
    'Nenhum resultado para esses filtros.';
  const format = value => value.split('-').reverse().join('/');
  for (const item of selected) {
    const card = element('article', '', 'pa-discover-card');
    const deadline = date(item.deadline);
    const details = [item.source, item.region].filter(Boolean).join(' · ');
    const information = [
      item.kind === 'catalogo' ? 'Página de referência' : '',
      item.kind === 'automatico' ? 'Aviso automático' : '',
      item.kind === 'automatico' && ['vagas', 'concursos', 'cursos'].includes(item.category) ? 'Confira o prazo na fonte' : '',
      item.kind === 'automatico' && date(item.found) ? 'Encontrado em ' + format(item.found) : '',
      deadline ? (deadline < current ? 'Encerrado em ' : 'Prazo até ') + format(deadline) : '',
      item.cost ? 'Custo ' + item.cost : '',
      date(item.checked) ? 'Conferido em ' + format(item.checked) : ''
    ].filter(Boolean);
    const link = element('a', 'Abrir fonte oficial');
    link.href = safeLink(item.url);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const top = element('div','','pa-discover-card-top');
    const star = element('button', favorites.has(item.url)?'★':'☆','pa-discover-star');
    star.type = 'button';
    star.setAttribute('aria-label','Favoritar '+item.title);
    star.setAttribute('aria-pressed',String(favorites.has(item.url)));
    star.addEventListener('click',()=>{
      if(favorites.has(item.url)) favorites.delete(item.url); else favorites.add(item.url);
      try {(window.RedeProfDados?.set||(()=>{}))('redeprof-discover-favorites',JSON.stringify([...favorites]));} catch {}
      render();
    });
    top.append(element('span',categories[item.category],'pa-discover-type'),star);
    card.append(top, element('h3', item.title),
      element('p', details));
    if (item.summary) card.append(element('p', item.summary));
    if (information.length) card.append(element('p', information.join(' · ')));
    card.append(link);
    results.append(card);
  }
}

async function readCatalog(url) {
  const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw Error('Catálogo indisponível');
  const data = await response.json();
  return data.filter(item => item && typeof item.title === 'string' &&
    Object.hasOwn(categories, item.category) && safeLink(item.url));
}

async function load() {
  if (loading) return;
  loading = true;
  const automaticRequest = readCatalog(automaticCatalog).catch(() => []);
  try {
    const curated = await readCatalog(catalog).catch(() => fallbackRecords);
    records = curated;
    loaded = true;
    render();

    const automatic = await automaticRequest;
    const knownUrls = new Set(curated.map(item => safeLink(item.url).replace(/\/$/, '')));
    records = curated.concat(automatic.flatMap(item => {
      const link = safeLink(item.url).replace(/\/$/, '');
      if (knownUrls.has(link) || !date(item.found)) return [];
      knownUrls.add(link);
      const { id, title, category, region, source, url, found } = item;
      return [{ id, title, category, region, source, url, found, kind: 'automatico' }];
    }));
    render();
  } finally {
    loading = false;
  }
}

for (const filter of filters) filter.addEventListener('change', render);
document.addEventListener('pa-discover-open', load);
render();
new MutationObserver(() => { if (!screen.hidden) load(); }).observe(screen, {attributes:true, attributeFilter:['hidden']});
if (!screen.hidden) load();

window.addEventListener('rp-workspace-loaded',()=>{
 favorites=new Set();preferences={region:'',categories:[]};onlyFavorites=false;search.value='';saved.setAttribute('aria-pressed','false');
 try{favorites=new Set(JSON.parse(RedeProfDados.get('redeprof-discover-favorites')||'[]'));const p=JSON.parse(RedeProfDados.get('redeprof-discover-interests')||'null');if(p&&Array.isArray(p.categories))preferences=p;}catch{}
 preferredRegion.value=preferences.region||'';for(const input of interestGrid.querySelectorAll('input'))input.checked=preferences.categories.includes(input.value);render();
});
