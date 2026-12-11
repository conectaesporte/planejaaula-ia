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
  }
];
let records = fallbackRecords;
let loaded = true;
let loading = false;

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
  const selected = records.filter(item => {
    if (category.value && item.category !== category.value) return false;
    if (region.value && item.region !== region.value) return false;
    const deadline = date(item.deadline);
    const expired = deadline && deadline < current;
    if (availability.value === 'encerradas') return expired;
    if (expired) return false;
    return availability.value !== 'abertas' || Boolean(deadline && item.kind !== 'catalogo');
  });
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
      deadline ? (deadline < current ? 'Encerrado em ' : 'Prazo até ') + format(deadline) : '',
      item.cost ? 'Custo ' + item.cost : '',
      date(item.checked) ? 'Conferido em ' + format(item.checked) : ''
    ].filter(Boolean);
    const link = element('a', 'Abrir fonte oficial');
    link.href = safeLink(item.url);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    card.append(element('span', categories[item.category], 'pa-discover-type'), element('h3', item.title),
      element('p', details));
    if (item.summary) card.append(element('p', item.summary));
    if (information.length) card.append(element('p', information.join(' · ')));
    card.append(link);
    results.append(card);
  }
}

async function load() {
  if (loading) return;
  loading = true;
  render();
  try {
    const response = await fetch(catalog, { cache: 'no-cache' });
    if (!response.ok) throw Error('Catálogo indisponível');
    const data = await response.json();
    records = data.filter(item => item && typeof item.title === 'string' &&
      Object.prototype.hasOwnProperty.call(categories, item.category) && safeLink(item.url));
    loaded = true;
    render();
  } catch {
    render();
    status.textContent += ' · Referências locais (atualização indisponível).';
  } finally {
    loading = false;
  }
}

for (const filter of filters) filter.addEventListener('change', render);
document.addEventListener('pa-discover-open', load);
render();
new MutationObserver(() => { if (!screen.hidden) load(); }).observe(screen, {attributes:true, attributeFilter:['hidden']});
if (!screen.hidden) load();
