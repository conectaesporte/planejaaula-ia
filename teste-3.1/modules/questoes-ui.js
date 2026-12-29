import {abrirBanco,listar,salvar,excluir,salvarLote} from './questoes-db.js';
const $=id=>document.getElementById(id), norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(), uid=()=>crypto.randomUUID();
let db,opening,items=[],edit=null,busy=false,limite=20,geradaIA=false;
const status=s=>$('bqStatus').textContent=s;
const fields=['disciplina','serie','conteudo','dificuldade','tipo','bncc','bloom','enunciado','justificativa','fonte','etiquetas'];
const val=k=>$('bq-'+k).value.trim();
function tipo(){const t=val('tipo');$('bqAlternativas').hidden=t!=='objetiva';$('bqVF').hidden=t!=='vf';$('bqResposta').hidden=!['discursiva','curta'].includes(t);$('bqCorreta').required=t==='objetiva';for(const x of $('bqAlternativas').querySelectorAll('input'))x.required=t==='objetiva';$('bqRespostaTexto').required=['discursiva','curta'].includes(t)}
function escolher(el,v){if(v&&!Array.from(el.options).some(o=>o.value===v)){const o=new Option(v,v);el.add(o)}el.value=v||''}
function limpar(){edit=null;geradaIA=false;$('bqForm').reset();$('bqEditorTitulo').textContent='Nova questão';tipo()}
let retornoEdicao=null;
function voltarDaEdicao(){
 const retorno=retornoEdicao;retornoEdicao=null;
 const acoes=$('bqLista').querySelectorAll('[data-editar-questao]');
 const origem=retorno?.id==null?$('bqNova'):Array.from(acoes).find(b=>b.dataset.editarQuestao===String(retorno.id));
 (origem||$('bqBusca')).focus({preventScroll:true});
 if(retorno)window.scrollTo({top:retorno.top,behavior:'instant'});
}
function editar(q){if(busy||!db)return;if(!$('bqForm').hidden&&!confirm('Descartar edição atual?'))return;if($('bqForm').hidden)retornoEdicao={id:q?.id,top:window.scrollY};limpar();if(q){edit={...q};for(const k of fields){const el=$('bq-'+k);if(el.tagName==='SELECT')escolher(el,q[k]);else el.value=q[k]||'';}for(let i=0;i<5;i++)$('bqAlt'+i).value=q.alternativas?.[i]?.texto||'';$('bqCorreta').value=String(q.alternativas?.findIndex(a=>a.id===q.respostaCorreta)??-1);$('bqVerdade').value=q.respostaCorreta==='F'?'F':'V';$('bqRespostaTexto').value=q.respostaEsperada||'';$('bqEditorTitulo').textContent='Editar questão'}tipo();$('bqForm').hidden=false;$('bq-disciplina').focus()}
function botao(label,fn){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;return b}
function salvarNaConta(questao){
 const detail={questao};
 window.dispatchEvent(new CustomEvent('pa-save-account-question',{detail}));
 if(!detail.resultado){status('A biblioteca individual está indisponível.');return;}
 acao(async()=>status(await detail.resultado));
}
function render(){const root=$('bqLista');root.replaceChildren();const busca=norm($('bqBusca').value),disc=norm($('bqFiltroDisc').value),serie=norm($('bqFiltroSerie').value),t=$('bqFiltroTipo').value,d=$('bqFiltroNivel').value;const ativos=[disc,serie,t,d].filter(Boolean).length;const resumo=$('rpBqFiltroResumo');if(resumo)resumo.textContent=ativos?ativos+(ativos===1?' ativo':' ativos'):'';const filtrados=items.filter(q=>(!busca||norm([q.enunciado,q.conteudo,q.disciplina,q.serie,q.bncc,q.etiquetas].join(' ')).includes(busca))&&(!disc||norm(q.disciplina)===disc)&&(!serie||norm(q.serie)===serie)&&(!t||q.tipo===t)&&(!d||q.dificuldade===d)&&(!$('bqFavoritas').checked||q.favorita));$('bqContagem').textContent=filtrados.length+' de '+items.length+' questões';$('bqMais').hidden=filtrados.length<=limite;for(const q of filtrados.slice(0,limite)){const card=document.createElement('article');card.className='bq-card';card.dataset.questaoId=q.id;const h=document.createElement('h3');h.textContent=q.enunciado;const p=document.createElement('p');p.textContent=[q.disciplina,q.serie,q.conteudo,({facil:'Fácil',media:'Média',dificil:'Difícil'})[q.dificuldade],({objetiva:'Objetiva',discursiva:'Discursiva',vf:'Verdadeiro ou falso',curta:'Resposta curta'})[q.tipo]].join(' · ');const actions=document.createElement('div');actions.className='actions';const fav=botao(q.favorita?'★ Favorita':'☆ Favoritar',()=>acao(async()=>{await salvar(db,{...q,favorita:!q.favorita});if(edit?.id===q.id)edit.favorita=!q.favorita;await atualizar();[...root.querySelectorAll('[data-fav]')].find(b=>b.dataset.fav===q.id)?.focus();if(!root.contains(document.activeElement))$('bqFavoritas').focus()}));fav.dataset.fav=q.id;fav.setAttribute('aria-pressed',String(q.favorita));const editarQuestao=botao('Editar',()=>editar(q));editarQuestao.dataset.editarQuestao=q.id;actions.append(fav,editarQuestao,botao('Excluir',()=>{if(confirm('Excluir esta questão?'))acao(async()=>{await excluir(db,q.id);if(edit?.id===q.id){limpar();$('bqForm').hidden=true}await atualizar();status('Questão excluída.');$('bqNova').focus()})}));actions.append(botao('Salvar nesta conta',()=>{if(!busy)salvarNaConta(q)}));const det=document.createElement('details');const sum=document.createElement('summary');sum.textContent='Ver questão e resposta';det.append(sum);for(const [i,a] of (q.alternativas||[]).entries()){const line=document.createElement('p');line.textContent='ABCDE'[i]+') '+a.texto+(a.id===q.respostaCorreta?' — correta':'');det.append(line)}const answer=document.createElement('p');answer.textContent=[q.respostaEsperada||(q.tipo==='vf'?(q.respostaCorreta==='V'?'Verdadeiro':'Falso'):''),q.justificativa].filter(Boolean).join('\n');det.append(answer);card.append(h,p,det,actions);root.append(card)}if(!filtrados.length){const p=document.createElement('p');p.textContent='Nenhuma questão encontrada.';root.append(p)}}
async function atualizar(){items=(await listar(db)).sort((a,b)=>b.atualizado.localeCompare(a.atualizado));for(const [id,k] of [['bqFiltroDisc','disciplina'],['bqFiltroSerie','serie']]){const el=$(id),v=el.value;for(const x of new Set(items.map(q=>q[k]).filter(Boolean)))if(!Array.from(el.options).some(o=>o.value===x))el.add(new Option(x,x));el.value=v}const dl=$('bqConteudos');dl.replaceChildren();for(const x of new Set(items.filter(q=>!val('disciplina')||norm(q.disciplina)===norm(val('disciplina'))).map(q=>q.conteudo).filter(Boolean))){const o=document.createElement('option');o.value=x;dl.append(o)}render()}
async function acao(fn){if(busy)return;if(!db){status('Banco indisponível. Reabra o módulo.');return}busy=true;try{await fn()}catch(e){status('Não foi possível concluir: '+e.message)}finally{busy=false}}
$('bqForm').onsubmit=e=>{e.preventDefault();acao(async()=>{const q=Object.fromEntries(fields.map(k=>[k,val(k)]));if(!q.disciplina||!q.serie||!q.conteudo||!q.enunciado)throw Error('Preencha os campos obrigatórios.');q.alternativas=[];if(q.tipo==='objetiva'){q.alternativas=Array.from({length:5},(_,i)=>({id:edit?.alternativas?.[i]?.id||uid(),texto:$('bqAlt'+i).value.trim()}));if(q.alternativas.some(a=>!a.texto)||new Set(q.alternativas.map(a=>norm(a.texto))).size!==5)throw Error('Informe cinco alternativas diferentes.');q.respostaCorreta=$('bqCorreta').value===''?null:q.alternativas[Number($('bqCorreta').value)]?.id;if(!q.respostaCorreta)throw Error('Selecione a resposta correta.')}else if(q.tipo==='vf')q.respostaCorreta=$('bqVerdade').value;else{q.respostaEsperada=$('bqRespostaTexto').value.trim();if(!q.respostaEsperada)throw Error('Informe a resposta esperada.')}if(items.some(x=>x.id!==edit?.id&&norm(x.enunciado)===norm(q.enunciado)&&norm(x.disciplina)===norm(q.disciplina)))throw Error('Já existe questão com este enunciado na disciplina.');const agora=new Date().toISOString();await salvar(db,{...q,id:edit?.id||uid(),versao:(edit?.versao||0)+1,origem:geradaIA?'ia':edit?.origem||'manual',materialOrigem:edit?.materialOrigem||null,numeroOrigem:edit?.numeroOrigem||null,status:'rascunho',favorita:edit?.favorita||false,criado:edit?.criado||agora,atualizado:agora,utilizacoes:edit?.utilizacoes||0});limpar();$('bqForm').hidden=true;await atualizar();status('Questão salva neste navegador.');voltarDaEdicao()})};
$('bq-tipo').onchange=tipo;$('bqNova').onclick=()=>editar(null);$('bqCancelar').onclick=()=>{if(busy)return;limpar();$('bqForm').hidden=true;voltarDaEdicao()};for(const id of ['bqBusca','bqFiltroDisc','bqFiltroSerie','bqFiltroTipo','bqFiltroNivel','bqFavoritas'])$(id).addEventListener('input',()=>{limite=20;render()});$('bqMais').onclick=()=>{limite+=20;render()};
window.abrirBancoQuestoes=async()=>{window.telaUX('bancoQuestoes');window.marcarNav('banco');try{if(!db){opening=opening||abrirBanco(document.documentElement.dataset.bqDb||'planejaaula-questoes-v1');try{db=await opening;db.onversionchange=()=>{db.close();db=null;status('Banco atualizado. Reabra o módulo.')}}finally{opening=null}}await atualizar();$('bqNova').disabled=false;$('bqImportar').disabled=false;status('Banco local pronto.')}catch(e){$('bqNova').disabled=true;$('bqImportar').disabled=true;status('Banco indisponível: '+e.message)}};
tipo();
import {extrair} from './questoes-importacao.js';
let candidatas=[],origens=[];
const limparImport=()=>{candidatas=[];$('bqImportLista').replaceChildren();$('bqConfirmar').disabled=true};
$('bqImportar').onclick=()=>{if(busy||!db)return;limparImport();origens=window.bqAvaliacoes();const sel=$('bqOrigem');sel.replaceChildren();for(const p of origens){const o=document.createElement('option');o.value=p.id;o.textContent=[p.dados.conteudo,p.dados.disciplina,p.dados.serie].filter(Boolean).join(' · ');sel.append(o)}$('bqImportPanel').hidden=false;$('bqExtrair').disabled=!origens.length;if(!origens.length)status('Nenhuma avaliação salva neste ambiente.');sel.focus()};
$('bqOrigem').onchange=()=>{if(!busy)limparImport()};$('bqFecharImport').onclick=()=>{if(busy)return;limparImport();$('bqImportPanel').hidden=true;$('bqImportar').focus()};
const duplicada=(q,lista)=>lista.some(x=>norm(x.enunciado)===norm(q.enunciado)&&norm(x.disciplina)===norm(q.disciplina));
$('bqExtrair').onclick=()=>{if(busy)return;limparImport();try{candidatas=extrair(origens.find(p=>p.id===$('bqOrigem').value));const root=$('bqImportLista');for(const q of candidatas){const card=document.createElement('article');card.className='bq-card';const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.disabled=!q.valida||duplicada(q,items)||!q.disciplina||!q.serie||!q.conteudo;cb.dataset.numero=q.numero;label.append(cb,document.createTextNode(' '+q.numero+'. '+q.enunciado));card.append(label);for(const [i,a] of q.alternativas.entries()){const p=document.createElement('p');p.textContent='ABCDE'[i]+') '+a.texto+(a.id===q.respostaCorreta?' — correta':'');card.append(p)}const p=document.createElement('p');p.textContent=cb.disabled?'Não importável: duplicada, metadados ausentes ou resposta inválida.':q.respostaEsperada||'Confira a alternativa correta acima.';card.append(p);root.append(card);cb.onchange=()=>{$('bqConfirmar').disabled=!root.querySelector('input:checked')}}status(candidatas.length+' questões extraídas. Selecione após conferir.')}catch(e){status(e.message)}};
$('bqConfirmar').onclick=()=>acao(async()=>{const selecionadas=[...$('bqImportLista').querySelectorAll('input:checked:not(:disabled)')].map(x=>Number(x.dataset.numero));const escolhidas=candidatas.filter(q=>selecionadas.includes(q.numero)&&q.valida&&q.disciplina&&q.serie&&q.conteudo);const existentes=await listar(db),lote=[];for(const q of escolhidas){if(duplicada(q,[...existentes,...lote]))continue;const {valida,numero,...dados}=q;const agora=new Date().toISOString();lote.push({...dados,numeroOrigem:numero,id:uid(),versao:1,criado:agora,atualizado:agora,favorita:false,utilizacoes:0})}if(!lote.length)throw Error('Nenhuma questão nova selecionada.');const gravadas=await salvarLote(db,lote);limparImport();$('bqImportPanel').hidden=true;await atualizar();status(gravadas+' questões importadas como rascunho. '+(escolhidas.length-gravadas)+' ignoradas por duplicidade.');$('bqImportar').focus()});
$('bq-disciplina').addEventListener('change',()=>{const dl=$('bqConteudos');dl.replaceChildren();for(const x of new Set(items.filter(q=>norm(q.disciplina)===norm(val('disciplina'))).map(q=>q.conteudo).filter(Boolean))){const o=document.createElement('option');o.value=x;dl.append(o)}});
let baseQuestaoPromise,seqBNCC=0;
const codBNCC=/\b(?:EI\d{2}[A-Z]{2}\d{2}|EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{2,3})\b/;
async function listarBNCCQuestao(){const seq=++seqBNCC,root=$('bqBNCCLista'),st=$('bqBNCCStatus');root.replaceChildren();const disc=val('disciplina'),serie=val('serie');if(!disc||!serie){st.textContent='Selecione disciplina e série.';return}st.textContent='Carregando habilidades…';try{baseQuestaoPromise=baseQuestaoPromise||fetch(new URL('../bncc-curricular-extraida.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Base indisponível');return r.json()});const base=await baseQuestaoPromise;if(seq!==seqBNCC)return;const busca=norm($('bqBNCCBusca').value);const rows=globalThis.BNCCFiltro.filtrar(base,disc,serie,val('conteudo')).filter(x=>norm(x.join(' ')).includes(busca));st.textContent=rows.length+' habilidades encontradas. Selecione as pertinentes; confira a redação na BNCC.';for(const x of rows){const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.style.width='auto';const linha=x[0]+' (BNCC, p. '+x[1]+'): '+x[2];cb.checked=val('bncc').split('\n').some(l=>l.match(codBNCC)?.[0]===x[0]);cb.onchange=()=>{const campo=$('bq-bncc');const linhas=campo.value.split('\n').filter(l=>l.trim()&&l.match(codBNCC)?.[0]!==x[0]);if(cb.checked)linhas.push(linha);const novo=linhas.join('\n');if(novo.length>12000){cb.checked=false;st.textContent='Limite de texto atingido.';return}campo.value=novo};label.append(cb,document.createTextNode(' '+linha));root.append(label)}}catch(e){baseQuestaoPromise=null;if(seq===seqBNCC)st.textContent='Não foi possível carregar a base. Informe manualmente.'}}
$('bqBNCCListar').onclick=()=>{$('bqBNCCPainel').hidden=false;listarBNCCQuestao();$('bqBNCCBusca').focus()};$('bqBNCCFechar').onclick=()=>{$('bqBNCCPainel').hidden=true;$('bqBNCCListar').focus()};$('bqBNCCBusca').oninput=listarBNCCQuestao;for(const k of ['disciplina','serie','bncc'])$('bq-'+k).addEventListener('change',()=>{if(!$('bqBNCCPainel').hidden)listarBNCCQuestao()});$('bqForm').addEventListener('reset',()=>{seqBNCC++;$('bqBNCCPainel').hidden=true;$('bqBNCCLista').replaceChildren()});

import {gerarQuestao} from './questoes-ia.js';
$('bqGerarIA').onclick=()=>acao(async()=>{
const owner=window.RedeProfIA.session;
const dados=Object.fromEntries(['disciplina','serie','conteudo','dificuldade','tipo','bncc','bloom'].map(k=>[k,val(k)]));
if(!dados.disciplina||!dados.serie||!dados.conteudo)throw Error('Preencha disciplina, série e conteúdo.');


if(val('enunciado')&&!confirm('Substituir o texto e as respostas atuais pela questão gerada?'))return;
const form=$('bqForm'),controls=[...form.querySelectorAll('input,select,textarea,button')].filter(el=>!el.disabled);controls.forEach(el=>el.disabled=true);
status('Gerando questão com IA. Aguarde até 110 segundos.');
try{const q=await gerarQuestao(dados,owner);if(owner.aborted)return;$('bq-enunciado').value=q.enunciado;$('bq-justificativa').value=q.justificativa;for(let i=0;i<5;i++)$('bqAlt'+i).value=dados.tipo==='objetiva'?q.alternativas[i]:'';$('bqCorreta').value=dados.tipo==='objetiva'?String('ABCDE'.indexOf(q.correta)):'';$('bqVerdade').value=dados.tipo==='vf'?q.correta:'V';$('bqRespostaTexto').value=['discursiva','curta'].includes(dados.tipo)?q.respostaEsperada:'';geradaIA=true;status('Questão gerada. Revise conteúdo e gabarito antes de salvar.');}finally{controls.forEach(el=>el.disabled=false);tipo();}
});

let loteIA=[];
function limparLoteIA(){loteIA=[];$('bqLoteLista').replaceChildren();$('bqLotePainel').hidden=true;}
$('bqForm').addEventListener('reset',limparLoteIA);
$('bqLoteFechar').onclick=()=>{if(!busy)limparLoteIA()};
$('bqLoteIA').onclick=()=>acao(async()=>{
const owner=window.RedeProfIA.session;
const dados=Object.fromEntries(['disciplina','serie','conteudo','dificuldade','tipo','bncc','bloom'].map(k=>[k,val(k)]));
if(!dados.disciplina||!dados.serie||!dados.conteudo)throw Error('Preencha disciplina, série e conteúdo.');
const n=Number($('bqQtdIA').value);if(!Number.isInteger(n)||n<2||n>5)throw Error('Quantidade inválida.');

if(!confirm('Gerar até '+n+' questões? Serão feitas até '+n+' chamadas à IA.'))return;
limparLoteIA();$('bqLotePainel').hidden=false;
const controls=[...$('bqForm').querySelectorAll('input,select,textarea,button')].filter(el=>!el.disabled);controls.forEach(el=>el.disabled=true);
let falha='';
try{for(let i=0;i<n;i++){status('Gerando questão '+(i+1)+' de '+n+'…');try{const q=await gerarQuestao({...dados,evitar:loteIA.map(x=>x.enunciado).join(' ').slice(0,700)},owner);if(owner.aborted)return;if(loteIA.some(x=>norm(x.enunciado)===norm(q.enunciado)))continue;const agora=new Date().toISOString(),alternativas=dados.tipo==='objetiva'?q.alternativas.map(texto=>({id:uid(),texto})):[];const item={...dados,id:uid(),enunciado:q.enunciado,justificativa:q.justificativa,alternativas,respostaCorreta:dados.tipo==='objetiva'?alternativas['ABCDE'.indexOf(q.correta)].id:dados.tipo==='vf'?q.correta:null,respostaEsperada:['discursiva','curta'].includes(dados.tipo)?q.respostaEsperada:'',fonte:'',etiquetas:'',origem:'ia',status:'rascunho',favorita:false,versao:1,criado:agora,atualizado:agora,utilizacoes:0};loteIA.push(item);}catch(e){if(owner.aborted)return;falha=e.message;break;}}}finally{controls.forEach(el=>el.disabled=false);tipo();}
for(const q of loteIA){const box=document.createElement('article');box.className='bq-card';const cb=document.createElement('input');cb.type='checkbox';cb.dataset.id=q.id;const label=document.createElement('label');label.append(cb,document.createTextNode(' '+q.enunciado));box.append(label);for(const [i,a] of q.alternativas.entries()){const p=document.createElement('p');p.textContent='ABCDE'[i]+') '+a.texto+(a.id===q.respostaCorreta?' — correta':'');box.append(p)}const p=document.createElement('p');p.textContent=[q.tipo==='vf'?q.respostaCorreta:q.respostaEsperada,q.justificativa].filter(Boolean).join(' — ');box.append(p);$('bqLoteLista').append(box)}
status(loteIA.length+' questões disponíveis para revisão. '+(falha?'Geração interrompida: '+falha:''));
});
$('bqLoteSalvar').onclick=()=>acao(async()=>{const ids=new Set([...$('bqLoteLista').querySelectorAll('input:checked')].map(x=>x.dataset.id));const escolhidas=loteIA.filter(q=>ids.has(q.id));if(!escolhidas.length)throw Error('Selecione pelo menos uma questão.');const n=await salvarLote(db,escolhidas);limparLoteIA();await atualizar();status(n+' questões salvas como rascunho. '+(escolhidas.length-n)+' duplicadas ignoradas.');});

let provaIds=[],questoesConta=null;
const chaveProva=(fonte,id)=>JSON.stringify([fonte,id]);
const acervoProva=()=>new Map([
 ...items.map(q=>[chaveProva('local',q.id),q]),
 ...(questoesConta||[]).map(q=>[chaveProva('conta',q.id),q]),
]);
function questoesDaProva(){
 const acervo=acervoProva();
 return provaIds.map(id=>acervo.get(id)).filter(Boolean);
}
function carregarQuestoesConta(){
 let registros;
 window.dispatchEvent(new CustomEvent('pa-read-account-questions',{detail:{receive:valor=>{registros=valor}}}));
 const anterior=JSON.stringify(questoesConta);
 questoesConta=Array.isArray(registros)?registros.filter(q=>typeof q.enunciado==='string'&&q.enunciado.trim()&&
  (q.alternativas==null||Array.isArray(q.alternativas)&&q.alternativas.every(a=>a&&typeof a.texto==='string'))):registros;
 if(anterior!==JSON.stringify(questoesConta)&&provaIds.some(id=>JSON.parse(id)[0]==='conta'))invalidarVersoes();
}
function renderMontador(){
 const root=$('bqProvaAcervo'),ordem=$('bqProvaOrdem'),busca=norm($('bqProvaBusca').value);
 const fonte=$('bqProvaFonte').value, acervo=acervoProva();
 root.replaceChildren();ordem.replaceChildren();
 const anteriores=provaIds.length;
 provaIds=provaIds.filter(id=>acervo.has(id));
 if(provaIds.length!==anteriores)invalidarVersoes();
 const disponiveis=fonte==='conta'?questoesConta:items;
 const filtrados=(disponiveis||[]).filter(q=>norm([q.disciplina,q.serie,q.conteudo,q.enunciado].join(' ')).includes(busca));
 $('bqProvaFonteStatus').textContent=disponiveis==null
  ? disponiveis===null?'Entre em Minha conta Google para acessar suas questões.':'Não foi possível acessar as questões da conta.'
  : filtrados.length?filtrados.length+' questões encontradas. Exibindo até 100.':'Nenhuma questão encontrada neste acervo.';
 for(const q of filtrados.slice(0,100)){
  const id=chaveProva(fonte,q.id),label=document.createElement('label'),cb=document.createElement('input');
  cb.type='checkbox';cb.checked=provaIds.includes(id);label.style.display='block';
  cb.onchange=()=>{
   const equivalente=provaIds.findIndex(key=>String(acervo.get(key).id)===String(q.id));
   if(!cb.checked)provaIds=provaIds.filter(key=>key!==id);
   else if(equivalente<0)provaIds.push(id);
   else provaIds[equivalente]=id;
   invalidarVersoes();renderMontador();
  };
  label.append(cb,document.createTextNode(' '+(q.disciplina||'')+' · '+q.enunciado));root.append(label);
 }
 for(const [i,id] of provaIds.entries()){
  const q=acervo.get(id),row=document.createElement('div');
  row.textContent=(i+1)+'. '+q.enunciado;
  const mover=d=>{
   const j=i+d;if(j<0||j>=provaIds.length)return;
   [provaIds[i],provaIds[j]]=[provaIds[j],provaIds[i]];
   invalidarVersoes();renderMontador();
  };
  row.append(botao('↑',()=>mover(-1)),botao('↓',()=>mover(1)),botao('Remover',()=>{
   provaIds=provaIds.filter(x=>x!==id);invalidarVersoes();renderMontador();
  }));
  ordem.append(row);
 }
 $('bqProvaAluno').disabled=$('bqProvaProfessor').disabled=!provaIds.length;
}
$('bqMontar').onclick=()=>{
 if(!db||busy)return;
 carregarQuestoesConta();$('bqMontador').hidden=false;renderMontador();
};
$('bqProvaFonte').onchange=()=>{
 if($('bqProvaFonte').value==='conta')carregarQuestoesConta();
 renderMontador();
};
window.addEventListener('pagehide',limparLoteIA);
window.addEventListener('pa-session-generation-change',()=>{
 limparLoteIA();
 questoesConta=null;
 if(provaIds.some(id=>JSON.parse(id)[0]==='conta')){
  provaIds=provaIds.filter(id=>JSON.parse(id)[0]!=='conta');
  invalidarVersoes();
 }
 if(!$('bqMontador').hidden)renderMontador();
});
$('bqProvaBusca').oninput=renderMontador;
$('bqProvaFechar').onclick=()=>{$('bqMontador').hidden=true};
function imprimirMontagem(professor){if(Number($('bqVersoesQtd').value)>1&&!versoesProva.length){status('Prepare os cadernos antes de imprimir.');return;}const qs=versoesProva.length?versoesProva[Number($('bqVersaoAtiva').value)]:questoesDaProva();if(!qs.length)return;
 const indice=Number($('bqVersaoAtiva').value);
 const titulo=versoesProva.length?tituloVersoes+' — Caderno '+'ABCD'[indice]:$('bqProvaTitulo').value||'Avaliação';
 imprimirCaderno(qs,titulo,professor);
}
function imprimirCaderno(qs,titulo,professor){const w=window.open('','_blank');if(!w){status('Permita a abertura de janelas para imprimir.');return;}w.opener=null;const d=w.document;d.title=titulo;const style=d.createElement('style');style.textContent='body{font:12pt Arial;margin:18mm;color:#111} article{break-inside:avoid;margin-bottom:18px} p{margin:6px 0} @page{size:A4;margin:15mm}';d.head.append(style);const add=(parent,tag,text)=>{const el=d.createElement(tag);el.textContent=text;parent.append(el);return el};add(d.body,'h1',d.title+(professor?' — Gabarito':''));if(!professor)add(d.body,'p','Nome: __________________________________ Turma: ______ Data: ___/___/_____');for(const [i,q] of qs.entries()){const art=add(d.body,'article','');add(art,'p',(i+1)+'. '+q.enunciado);for(const [j,a] of (q.alternativas||[]).entries())add(art,'p','ABCDE'[j]+') '+a.texto);if(q.tipo==='vf')add(art,'p','( ) Verdadeiro    ( ) Falso');if(professor){const resposta=q.tipo==='objetiva'?'ABCDE'[(q.alternativas||[]).findIndex(a=>a.id===q.respostaCorreta)]:q.tipo==='vf'?q.respostaCorreta:q.respostaEsperada;add(art,'p','Resposta: '+(resposta||'Revisar'));if(q.justificativa)add(art,'p',q.justificativa);}else if(['discursiva','curta'].includes(q.tipo))for(let j=0;j<(q.tipo==='curta'?2:4);j++)add(art,'p','________________________________________________________________');}w.focus();w.print();}
$('bqProvaAluno').onclick=()=>imprimirMontagem(false);$('bqProvaProfessor').onclick=()=>imprimirMontagem(true);

let versoesProva=[],tituloVersoes='';
function invalidarVersoes(){versoesProva=[];$('bqSalvarProva').disabled=true;$('bqVersaoAtiva').replaceChildren(new Option('A','0'));$('bqVersoesStatus').textContent='Prepare novamente os cadernos após alterar a seleção.';}
function embaralhar(xs){const a=[...xs];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
for(const id of ['bqVersoesQtd','bqMisturarQuestoes','bqMisturarAlternativas','bqProvaTitulo'])$(id).addEventListener('change',invalidarVersoes);
$('bqCriarVersoes').onclick=()=>{const qs=questoesDaProva();if(!qs.length){status('Selecione questões.');return;}const n=Number($('bqVersoesQtd').value);if(!Number.isInteger(n)||n<1||n>4)return;const mq=$('bqMisturarQuestoes').checked,ma=$('bqMisturarAlternativas').checked;if(ma&&!confirm('Confirme que as alternativas não dependem de letras, posição ou sequência.'))return;const base=JSON.parse(JSON.stringify(qs));versoesProva=Array.from({length:n},(_,i)=>(i&&mq?embaralhar(base):[...base]).map(q=>({...q,alternativas:i&&ma&&q.tipo==='objetiva'?embaralhar(q.alternativas):[...(q.alternativas||[])]})));tituloVersoes=$('bqProvaTitulo').value.trim()||'Avaliação';$('bqSalvarProva').disabled=false;$('bqVersaoAtiva').replaceChildren(...versoesProva.map((_,i)=>new Option('Caderno '+'ABCD'[i],String(i))));const distintos=new Set(versoesProva.map(v=>JSON.stringify(v.map(q=>[q.id,q.alternativas.map(a=>a.id)])))).size;$('bqVersoesStatus').textContent=n+' cadernos preparados; '+distintos+' combinações distintas. Imprima prova e gabarito do mesmo caderno sem regenerar.';};

const prefixoProvas='planejaaula-provas-montadas-v1:';
let escopoProvas=prefixoProvas+'visitante:';
const dialogProvas=$('bqProvasSalvas');
function copiarQuestaoDaProva(questao){
 const texto=valor=>typeof valor==='string'?valor:'';
 return {
  enunciado:texto(questao.enunciado),tipo:texto(questao.tipo),
  alternativas:(questao.alternativas||[]).map(a=>({id:String(a.id??''),texto:texto(a.texto)})),
  respostaCorreta:String(questao.respostaCorreta??''),respostaEsperada:texto(questao.respostaEsperada),
  justificativa:texto(questao.justificativa),
 };
}
function lerProvaSalva(chave){
 if(!chave.startsWith(escopoProvas))return null;
 try{
  const prova=JSON.parse(localStorage.getItem(chave));
  if(!prova||typeof prova.titulo!=='string'||!Number.isFinite(Date.parse(prova.salvaEm))||
     !Array.isArray(prova.cadernos)||prova.cadernos.length<1||prova.cadernos.length>4||
     prova.cadernos.some(c=>!Array.isArray(c)||!c.length||c.some(q=>!q||
      typeof q.enunciado!=='string'||!Array.isArray(q.alternativas)||
      q.alternativas.some(a=>!a||typeof a.texto!=='string'))))return null;
  return prova;
 }catch{return null;}
}
function atualizarCadernosSalvos(){
 const prova=lerProvaSalva($('bqArquivoProva').value);
 $('bqArquivoVersao').replaceChildren(...(prova?.cadernos||[]).map((_,i)=>new Option('Caderno '+'ABCD'[i],String(i))));
 $('bqArquivoAcoes').hidden=!prova;
 $('bqArquivoStatus').textContent=prova?'':'Nenhuma prova salva neste dispositivo para esta sessão.';
}
function abrirProvasSalvas(){
 try{
  const provas=Object.keys(localStorage).filter(chave=>chave.startsWith(escopoProvas))
   .map(chave=>({chave,prova:lerProvaSalva(chave)}))
   .filter(item=>item.prova).sort((a,b)=>b.prova.salvaEm.localeCompare(a.prova.salvaEm));
  $('bqArquivoProva').replaceChildren(...provas.map(({chave,prova})=>new Option(
   prova.titulo+' · '+new Date(prova.salvaEm).toLocaleString('pt-BR'),chave)));
  atualizarCadernosSalvos();
 }catch{
  $('bqArquivoProva').replaceChildren();$('bqArquivoAcoes').hidden=true;
  $('bqArquivoStatus').textContent='Não foi possível acessar as provas salvas.';
 }
 if(!dialogProvas.open)dialogProvas.showModal();
}
$('bqSalvarProva').onclick=()=>{
 if(!versoesProva.length)return;
 if(($('bqProvaTitulo').value.trim()||'Avaliação')!==tituloVersoes){
  invalidarVersoes();return;
 }
 try{
  const prova={titulo:tituloVersoes,salvaEm:new Date().toISOString(),
   cadernos:versoesProva.map(caderno=>caderno.map(copiarQuestaoDaProva))};
  localStorage.setItem(escopoProvas+uid(),JSON.stringify(prova));
  $('bqProvasStatus').textContent='Prova salva neste dispositivo. Abra Provas salvas para imprimir depois.';
 }catch{
  $('bqProvasStatus').textContent='Não foi possível salvar a prova. Confira o espaço disponível neste navegador.';
 }
};
$('bqAbrirProvas').onclick=abrirProvasSalvas;
$('bqArquivoProva').onchange=atualizarCadernosSalvos;
function imprimirProvaSalva(professor){
 const prova=lerProvaSalva($('bqArquivoProva').value);
 const indice=Number($('bqArquivoVersao').value);
 const caderno=prova?.cadernos[indice];
 if(!caderno){abrirProvasSalvas();return;}
 imprimirCaderno(caderno,prova.titulo+' — Caderno '+'ABCD'[indice],professor);
}
$('bqArquivoAluno').onclick=()=>imprimirProvaSalva(false);
$('bqArquivoProfessor').onclick=()=>imprimirProvaSalva(true);
window.addEventListener('pa-local-account-change',e=>{
 const uid=e.detail?.uid;
 const escopo=prefixoProvas+(typeof uid==='string'&&uid?'conta:'+encodeURIComponent(uid)+':':'visitante:');
 if(escopo===escopoProvas)return;
 escopoProvas=escopo;
 if(dialogProvas.open)dialogProvas.close();
 $('bqArquivoProva').replaceChildren();$('bqArquivoVersao').replaceChildren();
 $('bqArquivoAcoes').hidden=true;$('bqProvasStatus').textContent='';
});

const filtrosHistoricoBanco=['bqBusca','bqFiltroDisc','bqFiltroSerie','bqFiltroTipo','bqFiltroNivel'];
window.addEventListener('pa-capture-question-list',e=>{
 if(typeof e.detail?.receive!=='function')return;
 e.detail.receive({filtros:filtrosHistoricoBanco.map(id=>$(id).value),favoritas:$('bqFavoritas').checked,limite});
});
window.addEventListener('pa-restore-question-list',e=>{
 const salvo=e.detail;
 if(!salvo||!Array.isArray(salvo.filtros))return;
 filtrosHistoricoBanco.forEach((id,i)=>{
  const el=$(id);el.value=salvo.filtros[i];
  if(el instanceof HTMLSelectElement&&el.selectedIndex<0)el.selectedIndex=0;
 });
 $('bqFavoritas').checked=!!salvo.favoritas;
 limite=salvo.limite;render();
});

window.abrirQuestaoDaBusca=async id=>{
 await window.abrirBancoQuestoes();
 const questao=items.find(q=>q.id===id);
 if(!questao){status('A questão não está mais disponível no banco.');return;}
 for(const campo of filtrosHistoricoBanco)$(campo).value='';
 $('bqBusca').value=questao.enunciado;
 $('bqFavoritas').checked=false;
 limite=Math.max(20,items.length);render();
 const card=Array.from($('bqLista').children).find(el=>el.dataset.questaoId===String(id));
 if(!card)return;
 card.querySelector('details').open=true;
 card.querySelector('summary').focus({preventScroll:true});
 card.scrollIntoView({block:'center',behavior:'instant'});
};
