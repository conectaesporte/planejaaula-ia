import {classify} from './conflicts.js';
import {prepareCloudStorage} from './cloud-storage.js';
import {createUsageBudget} from './usage-budget.js';
import {createSyncCoordinator} from './sync-coordinator.js';
import {createOfflineQueue} from './offline-queue.js';
import {cloudConfigured} from './config.js';
import {prepareAuth} from './auth.js';
import {createAccountStorage} from './account-storage.js';
import {abrirBanco,listar} from '../modules/questoes-db.js';
export function mountSessionDialog(trigger){
 if(!trigger||trigger.dataset.sessionMounted)return;
 trigger.dataset.sessionMounted='true';
 const dialog=document.createElement('dialog');
 dialog.innerHTML='<header class="pa-account-heading"><div><span class="pa-account-beta">Beta</span><h2 id="paSessionTitle">Conta Google</h2></div><button type="button" data-close autofocus aria-label="Fechar janela da conta">×</button></header><div class="pa-account-summary"><p role="status" aria-live="polite" data-status></p><p data-profile></p><div class="pa-account-actions"><button type="button" class="primary" data-login aria-describedby="paAccountAccessHelp" disabled>Entrar com Google</button><button type="button" class="secondary" data-retry hidden>Tentar novamente</button><button type="button" class="secondary" data-logout hidden>Sair da conta</button><button type="button" class="secondary" data-open-backup hidden>Backup e sincronização</button></div><p id="paAccountAccessHelp" data-access-help></p><p class="pa-account-local">A biblioteca geral, a agenda, as turmas e o perfil legado são compartilhados neste navegador, mesmo sem entrar. Use um perfil de navegador exclusivo se o dispositivo for compartilhado. As cópias individuais e a memória da Pipa ficam separadas por conta neste dispositivo.</p></div>';
 dialog.setAttribute('aria-labelledby','paSessionTitle');
 dialog.classList.add('pa-account-hub');
 const style=document.createElement('style');
 style.textContent=`
 .pa-account-hub{box-sizing:border-box;width:min(460px,calc(100% - 24px));max-width:none;max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;padding:0;border:1px solid var(--border);border-radius:22px;background:var(--surface);color:var(--dark);box-shadow:0 24px 80px #0004}
 .pa-account-backup{width:min(760px,calc(100% - 24px))}
 .pa-account-hub::backdrop{background:#0b231f99}
 .pa-account-hub .pa-account-heading{position:sticky;top:0;z-index:1;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 18px;background:var(--soft);border-bottom:1px solid var(--border)}
 .pa-account-backup .pa-backup-inactive{display:none!important}
 .pa-backup-navigation{display:grid;gap:6px;padding:12px 18px 0}
 .pa-backup-navigation [data-status]:empty{display:none}
 .pa-account-hub h2{font-size:1.65rem;margin:4px 0 0;letter-spacing:-.03em}
 .pa-account-beta{display:inline-block;padding:3px 9px;border-radius:999px;background:var(--surface);color:var(--link);font-size:.78rem;font-weight:700}
 .pa-account-hub [data-close]{min-width:44px;font-size:1.4rem;background:var(--surface);color:var(--dark);border:1px solid var(--border)}
 .pa-account-summary{display:grid;gap:10px;padding:16px 18px 18px}
 .pa-account-summary [data-status]{font-weight:700}
 .pa-account-summary [data-profile]:empty,.pa-account-summary [data-access-help]:empty{display:none}
 .pa-account-actions{display:grid;gap:8px}
 .pa-account-hub [hidden]{display:none!important}
 .pa-account-hub .pa-account-local,.pa-account-hub [data-access-help]{color:var(--muted);font-size:.875rem}
 .pa-account-local{border-top:1px solid var(--border);padding-top:10px}
 .pa-account-hub h3{font-size:1.05rem;margin:0 0 12px}
 .pa-account-hub section:not([hidden]){display:grid;gap:10px;border:1px solid var(--border);border-radius:14px;padding:16px;margin:14px 18px;background:var(--soft)}
 .pa-account-hub p{margin:4px 0;line-height:1.5}
 .pa-account-hub button{min-height:44px;border-radius:9px;padding:8px 14px;white-space:normal;max-width:100%}
 .pa-account-hub button:focus-visible,.pa-account-hub input:focus-visible,.pa-account-hub select:focus-visible{outline:3px solid var(--link);outline-offset:2px}
 .pa-account-hub input,.pa-account-hub select{box-sizing:border-box;max-width:100%;width:100%;min-height:44px}
 .pa-account-hub ul{padding-inline-start:20px;margin:0}
 .pa-account-hub li{padding:8px 0;overflow-wrap:anywhere}
 .pa-account-hub li button{margin:4px}
 .pa-account-hub pre:empty{display:none}
 .pa-account-hub [data-profile]{font-weight:600;overflow-wrap:anywhere}
 .pa-account-hub [data-sync-counts]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;list-style:none;padding:0}
 .pa-account-hub [data-sync-counts] li{border:1px solid var(--border);border-radius:10px;padding:12px}
 @media(max-width:480px){.pa-account-hub section:not([hidden]){padding:12px}.pa-account-hub li button{display:block;width:100%;margin:6px 0}.pa-account-hub [data-sync-counts]{grid-template-columns:1fr}}
 `;
 document.head.append(style);
 const backupDialog = document.createElement('dialog');
 backupDialog.className = 'pa-account-hub pa-account-backup';
 backupDialog.setAttribute('aria-labelledby', 'paBackupSessionTitle');
 backupDialog.innerHTML = `<header class="pa-account-heading"><h2 id="paBackupSessionTitle">Backup e sincronização</h2><button type="button" data-close autofocus aria-label="Fechar backup e sincronização">×</button></header>
 <div class="pa-backup-navigation"><label for="paBackupArea">Seção</label><select id="paBackupArea">
 <option value="library">Materiais</option><option value="questions">Questões</option><option value="planning">Agenda e turmas</option><option value="preferences">Preferências</option><option value="sync-center">Sincronização</option>
 </select><p role="status" data-status></p></div>
 <section data-library hidden><h3>Cópias de materiais</h3><p>Materiais desta conta neste dispositivo. A biblioteca antiga permanece disponível para migração; nada será excluído automaticamente.</p><button type="button" data-save-editor>Salvar material aberto nesta conta</button><button type="button" data-copy>Copiar materiais da biblioteca atual</button><label>Migrar material ainda não associado <select data-material-select></select></label><button type="button" data-copy-selected>Copiar material selecionado</button><p data-library-status role="status"></p><ul data-records></ul><pre data-material-preview style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto"></pre></section><section data-questions hidden><h3>Cópias de questões</h3><p>Cópias locais experimentais.</p><button type="button" data-copy-questions>Copiar questões existentes</button><p data-questions-status role="status"></p><label>Pesquisar questões <input type="search" data-question-search placeholder="Disciplina ou enunciado"></label><label>Origem <select data-question-origin><option value="">Todas</option><option value="manual">Criadas manualmente</option><option value="importacao">Importadas</option><option value="ia">Geradas por IA</option><option value="desconhecida">Sem origem registrada</option></select></label><ul data-question-records></ul><pre data-question-preview style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto"></pre></section><section data-planning hidden><h3>Cópias de agenda e turmas</h3><p data-planning-status role="status"></p><button type="button" data-copy-planning>Copiar agenda e turmas</button><h4>Compromissos</h4><label>Pesquisar <input type="search" data-planning-search></label><ul data-agenda-records></ul><h4>Turmas</h4><ul data-class-records></ul><pre data-planning-preview style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto"></pre><button type="button" data-planning-export>Exportar agenda e turmas (JSON)</button></section><section data-preferences hidden><h3>Cópias de preferências</h3><p data-preferences-status role="status"></p><button type="button" data-copy-preferences>Copiar preferências atuais</button><ul data-preference-records></ul></section><section data-sync-center hidden><h3>Central de sincronização</h3><p data-sync-connection role="status"></p><p data-sync-state></p><ul data-sync-counts></ul><p data-sync-pending></p><button type="button" data-sync-refresh>Atualizar situação</button><button type="button" data-sync-send disabled>Enviar próxima operação</button><button type="button" data-sync-recover disabled>Recuperar materiais da nuvem</button><button type="button" data-sync-restart disabled>Reiniciar consulta</button><p data-sync-result role="status"></p><ul data-sync-conflicts></ul><pre data-sync-comparison style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto"></pre><p>Contagens locais. Nenhum envio automático. Cotas globais não consultadas.</p></section>`;
 document.body.append(dialog, backupDialog);
 const accountStatus = dialog.querySelector('[data-status]');
 const backupStatus = backupDialog.querySelector('[data-status]');
 const backupArea = backupDialog.querySelector('#paBackupArea');
 const backupSections = [...backupDialog.querySelectorAll('section')];
 const find = key => {
  if (key === 'status') return backupDialog.open ? backupStatus : accountStatus;
  const selector = '[data-' + key + ']';
  return dialog.querySelector(selector) || backupDialog.querySelector(selector);
 };
 function selectBackupArea() {
  for (const section of backupSections) {
   section.classList.toggle('pa-backup-inactive', !section.hasAttribute('data-' + backupArea.value));
  }
 }
 function openBackup(area = 'library') {
  if (!account) return;
  backupArea.value = area;
  selectBackupArea();
  backupStatus.textContent = '';
  if (!backupDialog.open) backupDialog.showModal();
  backupDialog.scrollTop = 0;
  render();
 }
 backupArea.addEventListener('change', () => {
  selectBackupArea();
  backupStatus.textContent = '';
 });
 backupDialog.querySelector('[data-close]').onclick = () => backupDialog.close();
 find('open-backup').onclick = () => openBackup();
 const probe=document.createElement('button');probe.type='button';probe.textContent='Testar conexão Firebase (documento fictício)';
 const probeStatus=document.createElement('p');probeStatus.setAttribute('role','status');
 const diagnostics = document.createElement('details');
 const diagnosticsTitle = document.createElement('summary');
 diagnosticsTitle.textContent = 'Diagnóstico da Beta';
 diagnostics.append(diagnosticsTitle, probe, probeStatus);
 find('sync-center').append(diagnostics);
 probe.onclick=()=>action(async()=>{
  const owner=account,uid=user?.uid;
  if(!owner||!uid||!navigator.onLine)return;
  if(!confirm('Criar ou verificar um único documento fictício na sua conta Firebase? Nenhum material real será enviado.'))return;
  probe.disabled=true;let cloud;
  try{
   cloud=await prepareCloudStorage({enabled:true,probeOnly:true});
   if(account!==owner)throw Error('Sessão alterada');
   const result=await cloud.createIfAbsent('materials',{id:'beta-connectivity-probe-v1',html:'<p>Teste fictício de conexão</p>',dados:{modo:'plano',conteudo:'Teste fictício'}},{confirmed:true});
   if(account===owner)probeStatus.textContent=result.created?'Documento fictício criado.':result.identical?'Documento fictício já existe e é idêntico.':'Conflito: nenhum dado sobrescrito.';
  }catch{if(account===owner)probeStatus.textContent='Falha no teste de conexão. Nenhum envio de material real foi solicitado.';}
  finally{cloud?.close();probe.disabled=false;}
 });

 // Isolated formatted editor. Allowlisted markup only; no shared autosave.
 const privateEditor=document.createElement('dialog');
 privateEditor.style.cssText='width:min(760px,calc(100% - 24px));max-height:90dvh;overflow:auto;padding:20px;border-radius:14px';
 privateEditor.innerHTML='<h2>Editar material da conta</h2><p>Edite o conteúdo mantendo a estrutura do documento. Salve explicitamente para preservar uma revisão.</p><div role="textbox" aria-label="Conteúdo do material" aria-multiline="true" contenteditable="true" style="min-height:45vh;border:1px solid #94a3b8;padding:12px;overflow-wrap:anywhere"></div><p role="status"></p><button type="button">Salvar alterações</button> <button type="button">Cancelar</button>';
 document.body.append(privateEditor);
 const privateText=privateEditor.querySelector('[contenteditable]'),privateStatus=privateEditor.querySelector('[role=status]'),[privateSave,privateCancel]=privateEditor.querySelectorAll('button');
 let privateSession=null;
 const exportBar=document.createElement('div');
 const exportTarget=document.createElement('select');exportTarget.setAttribute('aria-label','Versão da avaliação');
 exportTarget.append(new Option('Selecione a versão',''),new Option('Estudante','estudante'),new Option('Professor — gabarito','professor'));
 exportBar.append(exportTarget);
 for(const [label,word] of [['Exportar Word',true],['Imprimir / Salvar PDF',false]]){
  const button=document.createElement('button');button.type='button';button.textContent=label;exportBar.append(button);
  button.onclick=()=>{
   const session=privateSession;if(!session||privateSave.disabled)return;
   const assessment=session.record.dados?.modo==='avaliacao',destino=assessment?exportTarget.value:undefined;
   if(assessment&&!destino){privateStatus.textContent='Selecione a versão da avaliação.';return;}
   if(!confirm('Exportar o conteúdo atual do editor, inclusive alterações ainda não salvas?'))return;
   if(!account||session.owner!==account)return;
   let prefs=null;
   try{const saved=account.list('settings').find(r=>r.id==='documento');if(saved)prefs=JSON.parse(saved.value);}
   catch{privateStatus.textContent='Preferências individuais indisponíveis. Exportação cancelada.';return;}
   window.dispatchEvent(new CustomEvent('pa-export-account-material',{detail:{record:{...session.record,html:safeMarkup(privateText.innerHTML)},destino,word,prefs}}));
  };
 }
 privateEditor.append(exportBar);

 function safeMarkup(html){
  const template=document.createElement('template');template.innerHTML=html;
  const out=document.createElement('div'),allowed=new Set('DIV P H1 H2 H3 H4 H5 H6 UL OL LI STRONG B EM I U BR SPAN BLOCKQUOTE TABLE THEAD TBODY TR TH TD'.split(' '));
  function copy(n,p){if(n.nodeType===3){p.append(document.createTextNode(n.textContent));return;}if(n.nodeType!==1||['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','TEMPLATE'].includes(n.tagName))return;let target=p;if(allowed.has(n.tagName)){target=document.createElement(n.tagName.toLowerCase());p.append(target);}for(const child of n.childNodes)copy(child,target);}
  for(const n of template.content.childNodes)copy(n,out);return out.innerHTML;
 }
 privateText.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData?.getData('text/plain')||'');});
 privateText.addEventListener('drop',e=>e.preventDefault());
 function closePrivate(){privateSession=null;privateText.replaceChildren();privateStatus.textContent='';privateSave.disabled=false;privateText.contentEditable='true';if(privateEditor.open)privateEditor.close();}
 window.addEventListener('pa-close-private-editor',closePrivate);
 privateEditor.addEventListener('cancel',e=>{e.preventDefault();if(!privateSave.disabled&&confirm('Fechar sem salvar alterações pendentes?'))closePrivate();});
 privateCancel.onclick=()=>{if(!privateSave.disabled&&confirm('Fechar sem salvar alterações pendentes?'))closePrivate();};
 window.addEventListener('pa-open-private-editor',e=>{
  const {record,save,receive}=e.detail||{};
  if(typeof receive!=='function'||typeof save!=='function'||typeof record?.html!=='string')return;
  closePrivate();privateText.innerHTML=safeMarkup(record.html);
  privateSession={record,save,owner:account,initial:safeMarkup(privateText.innerHTML)};exportTarget.hidden=record.dados?.modo!=='avaliacao';exportTarget.value='';
  privateEditor.showModal();receive(true);
 });
 privateSave.onclick=async()=>{
  const session=privateSession;if(!session||privateSave.disabled)return;
  const value=safeMarkup(privateText.innerHTML);
  if(value===session.initial){privateStatus.textContent='Nenhuma alteração para salvar.';return;}
  if(!confirm('Salvar alterações nesta conta? A versão anterior será preservada.'))return;
  privateSave.disabled=true;privateText.contentEditable='false';
  try{await session.save({...session.record,html:value,atualizado:new Date().toISOString()});if(privateSession===session){session.initial=value;privateStatus.textContent='Salvo na conta local. Versão anterior preservada.';}}
  catch{if(privateSession===session)privateStatus.textContent='Não foi possível salvar. Verifique a sessão ou conflito de versões.';}
  finally{if(privateSession===session){privateText.contentEditable='true';privateSave.disabled=false;}}
 };
 let api,user=null,busy=false,loading=false,account=null,sessionReady=false,authFailed=false,authEpoch=0,unsubscribeAuth;
 function refreshMaterialSelect(){
  const select=find('material-select');select.replaceChildren(new Option('Selecione um material',''));find('copy-selected').disabled=true;
  if(!account)return;
  try{const rows=JSON.parse(localStorage.getItem('planejaaula-teste212-biblioteca-v1')??'[]');if(!Array.isArray(rows))return;
   const existing=new Set(account.list('materials').map(r=>String(r.id)));for(const r of rows){if(!r||!['string','number'].includes(typeof r.id)||!String(r.id).trim()||existing.has(String(r.id)))continue;select.add(new Option([r.dados?.conteudo||r.titulo||'Material',r.dados?.disciplina,r.dados?.serie].filter(Boolean).join(' · '),String(r.id)));}
  }catch{}
 }
 find('material-select').onchange=()=>{find('copy-selected').disabled=busy||!account||!find('material-select').value;};
 find('copy-selected').onclick=()=>{
  const id=find('material-select').value,owner=account;if(!id||!owner)return;
  action(async()=>{
   if(!navigator.locks)throw Error('Bloqueio indisponível');
   const key='planejaaula-teste212-biblioteca-v1',raw=localStorage.getItem(key),rows=JSON.parse(raw??'[]');
   const record=rows.find(r=>String(r?.id)===id);if(!record)throw Error('Material não encontrado');
   if(!confirm('Confirma que este material pertence a você e deseja associar uma cópia à sua conta?'))return;
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==owner||localStorage.getItem(key)!==raw)throw Error('Origem ou sessão alterada');
    if(owner.list('materials').some(r=>r.id===id))throw Error('Cópia existente');
    owner.put('materials',{...record,id});
   });
   if(account===owner)find('status').textContent='Material associado à conta. Original preservado.';
  });
 };
 find('save-editor').onclick=()=>action(async()=>{
  const owner=account;if(!owner)return;
  if(!navigator.locks){find('status').textContent='Este navegador não oferece o bloqueio necessário para salvar com segurança. Use um navegador compatível.';return;}
  let snapshot=null;
  window.dispatchEvent(new CustomEvent('pa-request-editor-material',{detail:{receive:value=>{snapshot=value;}}}));
  if(!snapshot||snapshot.id==null){find('status').textContent='Abra ou gere um material no editor primeiro.';return;}
  const record={...snapshot,id:String(snapshot.id)};
  const existing=owner.list('materials').find(r=>r.id===record.id);
  const expected=existing?JSON.stringify(existing):null;
  if(!confirm(existing?'Atualizar a cópia local desta conta? A versão anterior será preservada como outro material. O envio à nuvem continua manual.':'Salvar o material aberto na sua conta? Confirme que este conteúdo pertence a você. A biblioteca original será preservada.'))return;
  const saved=await navigator.locks.request('planejaaula-local-import',()=>{
   if(account!==owner)throw Error('Sessão alterada');
   const current=owner.list('materials').find(r=>r.id===record.id);
   if((current?JSON.stringify(current):null)!==expected){find('status').textContent='O material mudou durante a operação. Revise e tente novamente.';return false;}
   if(existing)owner.replaceMaterialWithBackup({...record,...(existing.tituloIndividual?{tituloIndividual:existing.tituloIndividual}:{})},expected);
   else owner.put('materials',record);
   return true;
  });
  if(saved&&account===owner)find('status').textContent=existing?'Material atualizado localmente. Versão anterior preservada.':'Material do editor salvo na biblioteca individual.';
 });
 function mostrarMaterialConta(current){
 const preview=find('material-preview');
 const doc=new DOMParser().parseFromString(typeof current.html==='string'?current.html:'','text/html');
 doc.querySelectorAll('script,style,template,noscript,iframe,object,embed').forEach(el=>el.remove());
 const body=doc.body;
 body.querySelectorAll('br').forEach(el=>el.replaceWith(doc.createTextNode('\n')));
 body.querySelectorAll('p,div,h1,h2,h3,h4,li,tr,section').forEach(el=>el.append(doc.createTextNode('\n')));
 preview.textContent=[String(current.tituloIndividual||current.dados?.conteudo||current.id),[current.dados?.disciplina,current.dados?.serie].filter(Boolean).join(' · '),body.textContent.trim()||'Conteúdo textual indisponível. Utilize a exportação JSON para preservar o registro.'].filter(Boolean).join('\n\n');
 }
 function mostrarQuestaoConta(current){
  const alternativas=Array.isArray(current.alternativas)?current.alternativas:[];
  const linhas=alternativas.map((item,i)=>String.fromCharCode(65+i)+') '+String(item?.texto??''));
  const resposta=current.tipo==='objetiva'?linhas[alternativas.findIndex(item=>item?.id===current.respostaCorreta)]:
   current.respostaEsperada||current.respostaCorreta;
  find('question-preview').textContent=[current.enunciado,...linhas,
   resposta?'Resposta: '+resposta:'',current.justificativa].filter(Boolean).join('\n');
 }
 function library(){
  refreshMaterialSelect();
  find("library").hidden=!account;find("records").replaceChildren();find("material-preview").textContent="";find("library-status").textContent="";find("copy").disabled=busy;find("save-editor").disabled=busy||!account;
  if(!account)return;
  try{const records=account.list("materials");find("library-status").textContent=records.length+" materiais nesta conta.";for(const record of records){const li=document.createElement("li");const title=String(record.tituloIndividual||record.dados?.conteudo||record.titulo||record.title||record.nome||record.id);li.textContent=title+' ';const owner=account;const view=document.createElement('button');view.type='button';view.textContent='Consultar';view.onclick=()=>{if(account!==owner)return;const current=owner.list('materials').find(r=>r.id===record.id);if(!current)return;mostrarMaterialConta(current);};const download=document.createElement('button');download.type='button';download.textContent='Baixar JSON';download.onclick=()=>{if(account!==owner)return;const current=owner.list('materials').find(r=>r.id===record.id);if(!current||!confirm('Baixar uma cópia deste material para este dispositivo?'))return;const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='material-'+String(current.id).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};const rename=document.createElement('button');rename.type='button';rename.textContent='Renomear cópia';rename.disabled=busy;rename.onclick=()=>action(async()=>{
 if(account!==owner||!navigator.locks)throw Error('Sessão indisponível');
 const current=owner.list('materials').find(r=>r.id===record.id);if(!current)return;
 const title=prompt('Novo título da cópia individual',String(current.tituloIndividual||current.dados?.conteudo||current.titulo||current.id));if(title===null||!title.trim())return;
 const snapshot=JSON.stringify(current);
 await navigator.locks.request('planejaaula-local-import',()=>{
  if(account!==owner||JSON.stringify(owner.list('materials').find(r=>r.id===record.id))!==snapshot)throw Error('Registro alterado');
  owner.put('materials',{...current,tituloIndividual:title.trim().slice(0,240)});
 });
 if(account===owner)find('status').textContent='Título individual atualizado. Original preservado.';
});const remove=document.createElement('button');remove.type='button';remove.textContent='Excluir cópia';remove.disabled=busy;remove.onclick=()=>action(async()=>{
 if(account!==owner||!navigator.locks)throw Error('Sessão indisponível');
 const current=owner.list('materials').find(r=>r.id===record.id);if(!current||!confirm('Excluir somente esta cópia individual? O material da biblioteca original não será alterado.'))return;
 const snapshot=JSON.stringify(current);
 await navigator.locks.request('planejaaula-local-import',()=>{
  if(account!==owner||JSON.stringify(owner.list('materials').find(r=>r.id===record.id))!==snapshot)throw Error('Registro alterado');
  owner.remove('materials',record.id);
 });
 if(account===owner)find('status').textContent='Cópia individual excluída.';
});const enqueue=document.createElement('button');enqueue.type='button';enqueue.textContent='Preparar envio';enqueue.disabled=busy;enqueue.onclick=()=>action(async()=>{
 if(account!==owner||!navigator.locks)return;
 const current=owner.list('materials').find(r=>r.id===record.id);if(!current||!confirm('Preparar cópia para envio futuro? Nenhum dado será enviado agora.'))return;
 await navigator.locks.request('planejaaula-local-import',()=>{
  if(account!==owner||JSON.stringify(owner.list('materials').find(r=>r.id===record.id))!==JSON.stringify(current))throw Error('Registro alterado');
  const q=createOfflineQueue({uid:user.uid});try{if(q.list().some(e=>e.collection==='materials'&&e.record.id===current.id))throw Error('Já na fila');q.enqueue({collection:'materials',record:current,token:crypto.randomUUID()});}finally{q.close();}
 });
 if(account===owner)find('status').textContent='Cópia adicionada à fila local.';
});const direct=document.createElement('button');direct.type='button';direct.textContent='Editar na conta';direct.disabled=busy||!navigator.locks||!!record.localRevisionOf;
 direct.onclick=()=>{
  if(account!==owner||busy||!navigator.locks)return;
  const current=owner.list('materials').find(r=>r.id===record.id);
  if(!current||current.localRevisionOf||!confirm('Editar diretamente nesta conta? Use Salvar alterações para salvar.'))return;
  let expected=JSON.stringify(current),opened=false;
  window.dispatchEvent(new CustomEvent('pa-open-private-editor',{detail:{record:current,receive:v=>{opened=v===true;},save:async item=>{
   if(account!==owner)throw Error('Sessão encerrada');
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==owner||item.id!==current.id)throw Error('Sessão alterada');
    owner.replaceMaterialWithBackup(item,expected);expected=JSON.stringify(item);
   });
  }}}));
  if(opened)dialog.close();else find('status').textContent='Editor individual indisponível.';
 };
 const derivar=document.createElement('button');
 derivar.type='button';derivar.disabled=busy;
 derivar.textContent=record.dados?.modo==='avaliacao'?'Criar plano a partir da atividade':'Criar atividade a partir do plano';
 derivar.onclick=()=>{
  if(account!==owner||busy)return;
  const atual=owner.list('materials').find(item=>item.id===record.id);
  if(!atual)return;
  window.dispatchEvent(new CustomEvent('pa-derive-account-material',{detail:{registro:atual,receive:aberto=>{
   if(!aberto)find('status').textContent='Material mantido na biblioteca.';
  }}}));
 };
 li.append(view,direct,derivar,download,rename,remove,enqueue);
 if(typeof record.localRevisionOf==='string'&&record.localRevisionOf!==record.id){
  const label=document.createElement('small');label.textContent=' Histórico local'+(record.localRevisionAt?' — '+String(record.localRevisionAt):'');li.append(label);
  const restore=document.createElement('button');restore.type='button';restore.textContent='Restaurar versão';restore.disabled=busy;
  restore.onclick=()=>action(async()=>{
   if(account!==owner||!navigator.locks)throw Error('Sessão indisponível');
   const all=owner.list('materials'),revision=all.find(r=>r.id===record.id),target=all.find(r=>r.id===record.localRevisionOf);
   if(!revision||revision.localRevisionOf!==record.localRevisionOf||!target||target.localRevisionOf){find('status').textContent='Material original indisponível. O histórico permanece preservado.';return;}
   const expected=JSON.stringify(target),revisionSnapshot=JSON.stringify(revision);
   if(!confirm('Restaurar esta versão na biblioteca individual? A versão atual também será preservada. Nenhum envio à nuvem será realizado.'))return;
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==owner||JSON.stringify(owner.list('materials').find(r=>r.id===revision.id))!==revisionSnapshot)throw Error('Histórico alterado');
    const {localRevisionOf,localRevisionAt,...data}=revision;
    owner.replaceMaterialWithBackup({...data,id:target.id,tituloIndividual:target.tituloIndividual||target.dados?.conteudo||target.id,atualizado:new Date().toISOString()},expected);
   });
   if(account===owner)find('status').textContent='Versão restaurada localmente. A versão anterior à restauração foi preservada.';
  });li.append(restore);
 }
 find("records").append(li);}}catch{find("library-status").textContent="Não foi possível ler os materiais locais.";}
 }
 const questionOrigins={manual:'Manual',importacao:'Importada',ia:'Gerada por IA',desconhecida:'Sem origem registrada'};
 const questionOrigin=q=>Object.hasOwn(questionOrigins,q.origem)?q.origem:'desconhecida';
 function questions(){
  find('questions').hidden=!account;find('question-records').replaceChildren();find('question-preview').textContent='';find('copy-questions').disabled=busy;find('questions-status').textContent='';
  if(!account)return;
  try{
   const owner=account,records=owner.list('questions'),norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   const query=norm(find('question-search').value).trim();
   const origin=find('question-origin').value;
   const matches=records.filter(q=>(!origin||questionOrigin(q)===origin)&&norm([q.disciplina,q.enunciado,q.serie,q.tipo,q.dificuldade].join(' ')).includes(query));
   find('questions-status').textContent=matches.length+' de '+records.length+' questões. Exibindo até 50.';
   for(const q of matches.slice(0,50)){
    const li=document.createElement('li');li.textContent=String(q.disciplina||'')+' — '+String(q.enunciado||q.id).slice(0,240)+' · '+questionOrigins[questionOrigin(q)]+' ';
    for(const mode of ['Consultar','Baixar JSON']){
     const b=document.createElement('button');b.type='button';b.textContent=mode;
     b.onclick=()=>{if(account!==owner)return;try{const current=owner.list('questions').find(r=>r.id===q.id);if(!current)return;const json=JSON.stringify(current,null,2);if(mode==='Consultar'){mostrarQuestaoConta(current);return;}if(!confirm('Baixar uma cópia desta questão?'))return;const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='questao-'+String(q.id).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{find('questions-status').textContent='Não foi possível consultar ou exportar a questão.';}};
     li.append(b);
    }
    find('question-records').append(li);
   }
  }catch{find('questions-status').textContent='Não foi possível ler as questões locais.';}
 }
 function planning(){
  find('planning-preview').textContent='';find('planning').hidden=!account;find('agenda-records').replaceChildren();find('class-records').replaceChildren();find('copy-planning').disabled=busy;find('planning-status').textContent='';
  if(!account)return;
  try{
   const agenda=account.list('agenda'),saved=account.list('settings').find(r=>r.id==='turmas');
   const classes=saved?JSON.parse(saved.value):[];
   if(!Array.isArray(classes))throw Error('Turmas inválidas');
   find('planning-status').textContent=agenda.length+' registros na agenda · '+classes.length+' turmas. Exibindo até 50 de cada.';
   for(const [records,element] of [[agenda,'agenda-records'],[classes,'class-records']])for(const r of records.filter(r=>JSON.stringify(r).toLocaleLowerCase('pt-BR').includes(find('planning-search').value.toLocaleLowerCase('pt-BR'))).slice(0,50)){
    const li=document.createElement('li');li.textContent=String(r?.titulo||r?.nome||r?.turma||r?.id||(typeof r==='string'?r:'Registro')).slice(0,240);const owner=account;const b=document.createElement('button');b.type='button';b.textContent='Consultar';b.onclick=()=>{if(account===owner)find('planning-preview').textContent=JSON.stringify(r,null,2);};li.append(' ',b);find(element).append(li);
   }
  }catch{find('planning-status').textContent='Não foi possível ler agenda ou turmas.';}
 }
 const preferences={
 documento:['planejaaula-teste212-documento-v1','Documentos'],
 perfil:['planejaaula-teste212-perfil-v1','Perfil profissional'],
 tema:['planejaaula-teste212-tema-v1','Tema'],
 visao:['planejaaula-teste212-visao-v1','Visualização'],
 favoritos:['planejaaula-teste212-temas-favoritos','Temas favoritos'],
 intensidade:['planejaaula-teste212-temas-intensidade','Intensidade visual'],
 animacao:['planejaaula-teste212-temas-animacao','Animações']
 };
 function renderPreferences(){
  find('preferences').hidden=!account;find('preference-records').replaceChildren();find('preferences-status').textContent='';find('copy-preferences').disabled=busy;
  if(!account)return;
  try{
   const owner=account, saved=new Map(owner.list('settings').map(r=>[r.id,r]));
   const form=document.createElement('fieldset');const legend=document.createElement('legend');legend.textContent='Personalização individual de documentos';form.append(legend);
   const before=saved.get('documento');let prefs={};try{prefs=JSON.parse(before?.value||'{}')||{};}catch{}
   const fields={};
   const options={modelo:['institucional','compacto','classico'],fonte:['Arial','Times New Roman','Calibri','Georgia','Verdana'],tamanho:['11','10','12','13','14'],margem:['1.5','1','2','2.5','3'],espaco:['1.15','1.0','1.5','2.0'],posicao:['esquerda','centro','direita','ocultar'],economia:['normal','economico'],revisao:['ocultar','incluir']};
   for(const [key,label] of Object.entries({escola:'Escola',professor:'Professor(a)',subtitulo:'Subtítulo',modelo:'Modelo',fonte:'Fonte',tamanho:'Tamanho (pt)',margem:'Margem (cm)',espaco:'Espaçamento',posicao:'Posição do logotipo',economia:'Impressão',revisao:'Revisão pedagógica'})){
    const row=document.createElement('label');row.style.display='block';row.textContent=label+' ';
    const input=document.createElement(options[key]?'select':'input');if(options[key])for(const value of options[key])input.append(new Option(value,value));else input.maxLength=300;
    if(typeof prefs[key]==='string'&&(!options[key]||options[key].includes(prefs[key])))input.value=prefs[key];input.disabled=busy;fields[key]=input;row.append(input);form.append(row);
   }
   let logo=typeof prefs.logo==='string'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(prefs.logo)?prefs.logo:'';
   const preview=document.createElement('img');preview.alt='Logotipo individual';preview.style.cssText='max-width:120px;max-height:90px;object-fit:contain';
   const showLogo=()=>{preview.hidden=!logo;if(logo)preview.src=logo;else preview.removeAttribute('src');};showLogo();
   const upload=document.createElement('input');upload.type='file';upload.accept='image/png,image/jpeg';upload.setAttribute('aria-label','Logotipo individual');upload.disabled=busy;
   const remove=document.createElement('button');remove.type='button';remove.textContent='Remover logotipo';remove.disabled=busy;
   const logoStatus=document.createElement('p');logoStatus.setAttribute('role','status');let generation=0;
   upload.onchange=async()=>{const ticket=++generation,f=upload.files[0];if(!f)return;
    if(!['image/png','image/jpeg'].includes(f.type)||f.size>512*1024){logoStatus.textContent='Selecione PNG ou JPEG de até 512 KB.';upload.value='';return;}
    save.disabled=true;
    try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f);});
     const img=new Image();img.src=data;await img.decode();
     if(ticket!==generation||account!==owner)return;
     logo=data;showLogo();logoStatus.textContent='Logotipo preparado. Salve as preferências para confirmar.';
    }catch{if(ticket===generation)logoStatus.textContent='Imagem inválida.';}
    finally{if(ticket===generation)save.disabled=busy||!navigator.locks;}
   };
   remove.onclick=()=>{generation++;logo='';upload.value='';showLogo();save.disabled=busy||!navigator.locks;logoStatus.textContent='Remoção preparada. Salve as preferências para confirmar.';};
   form.append(preview,upload,remove,logoStatus);
   const save=document.createElement('button');save.type='button';save.textContent='Salvar preferências individuais';save.disabled=busy||!navigator.locks;form.append(save);
   save.onclick=()=>{const values=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));action(async()=>{
    if(account!==owner||!navigator.locks)return;
    await navigator.locks.request('planejaaula-local-import',()=>{
     if(account!==owner||owner.list('settings').find(r=>r.id==='documento')?.value!==before?.value)throw Error('Preferências alteradas');
     owner.put('settings',{id:'documento',value:JSON.stringify({...values,logo})});
    });
    if(account===owner)find('status').textContent='Preferências individuais salvas neste dispositivo.';
   });};
   const entry=document.createElement('li');entry.append(form);find('preference-records').append(entry);

   for(const [id,[key,label]] of Object.entries(preferences)){
    const li=document.createElement('li'), record=saved.get(id);li.textContent=label+': '+(record?'cópia salva':'não copiado');
    if(record&&typeof record.value==='string'){
     const b=document.createElement('button');b.type='button';b.textContent='Restaurar no dispositivo';b.disabled=busy;
     b.onclick=()=>action(async()=>{
      if(account!==owner||!navigator.locks)throw Error('Sessão ou bloqueio indisponível');
      const before=localStorage.getItem(key);
      if(before===record.value){find('status').textContent='Preferência já corresponde à cópia.';return;}
      if(!confirm('Restaurar '+label+'? A configuração atual deste navegador será substituída. A alteração poderá exigir reabrir o aplicativo.'))return;
      await navigator.locks.request('planejaaula-local-import',()=>{
       if(account!==owner||localStorage.getItem(key)!==before||owner.list('settings').find(r=>r.id===id)?.value!==record.value)throw Error('Dados alterados');
       const backupKey='planejaaula-preference-backup-v1:'+encodeURIComponent(user.uid)+':'+id;
       localStorage.setItem(backupKey,JSON.stringify({value:before,at:new Date().toISOString()}));
       localStorage.setItem(key,record.value);
      });
      if(account===owner)find('status').textContent='Preferência restaurada no armazenamento local. Reabra o aplicativo para aplicar, se necessário.';
     });
     li.append(' ',b);
    }
    find('preference-records').append(li);
   }
   find('preferences-status').textContent='Cópias locais. Restauração manual altera as preferências compartilhadas deste navegador; não há troca automática por conta.';
  }catch{find('preferences-status').textContent='Não foi possível ler preferências.';}
 }
 function changeUser(value){window.dispatchEvent(new Event('pa-session-generation-change'));if(account)window.dispatchEvent(new Event('pa-account-session-ending'));window.dispatchEvent(new Event('pa-close-private-editor'));recoveryCursor=null;recoveryDone=false;find("sync-conflicts").replaceChildren();find("sync-comparison").textContent="";find("sync-result").textContent="";find("planning-search").value="";find("planning-preview").textContent="";find("question-search").value="";find("question-origin").value="";find("question-preview").textContent="";account?.close();account=null;user=value;find("records").replaceChildren();if(value)account=createAccountStorage({uid:value.uid});window.dispatchEvent(new CustomEvent('pa-local-account-change',{detail:{uid:value?.uid??null}}));}

 const syncBudget=createUsageBudget();
 let recoveryCursor=null,recoveryDone=false;
 find('sync-restart').onclick=()=>{recoveryCursor=null;recoveryDone=false;find('sync-conflicts').replaceChildren();find('sync-comparison').textContent='';renderSync();};
 find('sync-recover').onclick=()=>action(async()=>{
  const owner=account,uid=user?.uid;
  if(!owner||!uid||!cloudConfigured()||!navigator.onLine||!navigator.locks||recoveryDone)return;
  if(!confirm('Consultar até 20 materiais da sua conta na nuvem? Materiais locais existentes não serão substituídos.'))return;
  const reservation=syncBudget.reserve({key:'recover-materials',reads:20});
  if(!reservation.allowed){find('sync-result').textContent=reservation.reason==='cooldown'?'Aguarde 15 segundos entre consultas.':'Limite preventivo desta sessão atingido. Não serão feitas novas leituras.';return;}
  let cloud;
  try{
   cloud=await prepareCloudStorage({enabled:true});
   const page=await cloud.readPage('materials',{after:recoveryCursor,limit:20});
   if(account!==owner||user?.uid!==uid)throw Error('Sessão alterada');
   const valid=page.records.filter(r=>{
    const p=r.data?.data;
    return r.data?.schemaVersion===1&&p?.id===r.id&&typeof p.html==='string'&&p.dados&&typeof p.dados==='object'&&!Array.isArray(p.dados)&&Object.values(p.dados).every(v=>typeof v==='string');
   }).map(r=>r.data.data);
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==owner||user?.uid!==uid)throw Error('Sessão alterada');
    const locals=new Map(owner.list('materials').map(r=>[r.id,r]));
    const conflicts=valid.filter(remote=>locals.has(remote.id)&&classify(locals.get(remote.id),remote)==='conflict');
    const result=owner.importMissingMaterials(valid);
    find('sync-conflicts').replaceChildren();
    find('sync-comparison').textContent='';
    for(const remote of conflicts){
     const local=locals.get(remote.id),li=document.createElement('li'),button=document.createElement('button');
     li.textContent=String(local.tituloIndividual||local.dados?.conteudo||local.id)+' — versões diferentes. ';
     button.type='button';button.textContent='Comparar versões';
     button.onclick=()=>{
      if(account!==owner)return;
      find('sync-comparison').textContent='LOCAL (no momento da consulta)\n'+JSON.stringify(local,null,2)+'\n\nNUVEM (no momento da consulta)\n'+JSON.stringify(remote,null,2);
     };
     li.append(button);find('sync-conflicts').append(li);
    }
    recoveryCursor=page.next;recoveryDone=page.next===null;
    find('sync-result').textContent=result.added+' recuperados; '+result.skipped+' existentes preservados ('+conflicts.length+' divergentes); '+(page.records.length-valid.length)+' incompatíveis ignorados. '+(recoveryDone?'Consulta concluída.':'Há possibilidade de mais materiais; consulte a próxima página.');
   });
  }finally{cloud?.close();}
 });

 find('sync-send').onclick=()=>action(async()=>{
  const owner=account,uid=user?.uid;
  if(!owner||!uid||!cloudConfigured()||!navigator.onLine||!navigator.locks)return;
  const queue=createOfflineQueue({uid});
  let coordinator,cloud;
  try{
   const first=queue.list()[0];if(!first)return;
   if(!confirm('Enviar uma cópia do registro '+first.record.id+' à nuvem da sua conta? Registros existentes não serão substituídos.'))return;
   await navigator.locks.request('planejaaula-local-import',async()=>{
    if(account!==owner||JSON.stringify(queue.list()[0])!==JSON.stringify(first))throw Error('Fila ou sessão alterada');
    cloud=await prepareCloudStorage({enabled:true});
    if(account!==owner)throw Error('Sessão alterada');
    coordinator=createSyncCoordinator({queue,cloud,budget:syncBudget});
    const result=await coordinator.flushOne({confirmed:true});
    if(account===owner)find('sync-result').textContent=({delivered:'Envio confirmado.',conflict:'Registro já existe na nuvem; operação preservada.',limited:'Limite preventivo atingido.',empty:'Fila vazia.'})[result.status]||'Entrega não confirmada.';
   });
  }finally{if(coordinator)coordinator.close();else{queue.close();cloud?.close();}}
 });
 function renderSync(){
  find('sync-send').disabled=true;
  find('sync-recover').disabled=busy||!account||!user||!cloudConfigured()||!navigator.onLine||!navigator.locks||recoveryDone;
  find('sync-restart').disabled=busy||!account||(!recoveryCursor&&!recoveryDone);
  find('sync-center').hidden=!account;
  find('sync-counts').replaceChildren();
  find('sync-pending').textContent='';
  find('sync-connection').textContent='';
  find('sync-state').textContent='';
  if(!account||!user)return;
  find('sync-connection').textContent=navigator.onLine?'Rede aparentemente disponível (servidor não verificado).':'Dispositivo offline.';
  find('sync-state').textContent=cloudConfigured()?'Configuração de nuvem habilitada; operações manuais.':'Sincronização desativada.';
  try{
   for(const [collection,label] of [['materials','Materiais'],['questions','Questões'],['agenda','Agenda'],['settings','Configurações']]){
    const li=document.createElement('li');li.textContent=label+': '+account.list(collection).length;find('sync-counts').append(li);
   }
   const queue=createOfflineQueue({uid:user.uid});
   try{const count=queue.list().length;find('sync-pending').textContent=count+' operações pendentes nesta conta e dispositivo.';find('sync-send').disabled=busy||!count||!cloudConfigured()||!navigator.onLine||!navigator.locks;}finally{queue.close();}
  }catch{find('sync-counts').replaceChildren();find('sync-pending').textContent='Não foi possível consultar os dados locais.';}
 }
 find('sync-refresh').onclick=renderSync;
 window.addEventListener('online',()=>{if(authFailed&&!loading)open(false);else render();});
 window.addEventListener('offline',render);
 const homeAccount = document.getElementById('paHomeAccount');
 homeAccount?.addEventListener('click', () => open());
 function renderHomeAccount() {
  if (!homeAccount) return;
  const name = user?.displayName?.trim();
  const initials = name?.split(/\s+/).slice(0, 2).map(part => [...part][0]).join('').toLocaleUpperCase('pt-BR');
  const status = user ? 'Google conectado' : authFailed ? 'Conexão indisponível' :
    !sessionReady ? 'Verificando sessão…' : 'Entrar com Google';
  const fields = [
   [homeAccount.querySelector('[data-home-name]'), name || 'Conta Google'],
   [homeAccount.querySelector('[data-home-state]'), status],
   [homeAccount.querySelector('.pa-home-avatar'), initials || '●']
  ];
  for (const [element, value] of fields) {
   if (element.textContent !== value) element.textContent = value;
  }
  homeAccount.classList.toggle('is-connected', !!user);
 }
 function render(){
  renderHomeAccount();
  find('profile').textContent=user?[user.displayName,user.email].filter(Boolean).join(' · '):'';
  const offline = !navigator.onLine;
  find('open-backup').hidden=!account;
  if (!account && backupDialog.open) backupDialog.close();
  find('login').hidden=!!user;
  find('login').disabled=!api||!sessionReady||busy||offline;
  find('retry').hidden=!!user||!authFailed||loading;
  find('retry').disabled=offline;
  find('access-help').textContent=user?'':offline?'Você está offline. Conecte-se à internet para entrar com Google.':loading?'Aguarde enquanto a conexão com o Google é preparada.':authFailed?'Verifique a conexão e toque em Tentar novamente.':'';
  find('logout').hidden=!user;find('logout').disabled=busy;library();questions();planning();renderPreferences();renderSync();
 }
 async function open(show=true){
  if(show&&!dialog.open)dialog.showModal();
  if(api){render();return;}
  if(loading)return;
  loading=true;authFailed=false;accountStatus.textContent='Preparando autenticação…';render();
  try{
   const epoch=++authEpoch;
   api=await prepareAuth({enabled:true});
   const subscription=api.subscribe(value=>{if(epoch!==authEpoch)return;sessionReady=true;authFailed=false;changeUser(value);accountStatus.textContent=user?'Conta conectada.':'Nenhuma conta conectada.';render();},()=>{
    if(epoch!==authEpoch)return;
    authEpoch++;unsubscribeAuth?.();unsubscribeAuth=undefined;api=undefined;sessionReady=false;authFailed=true;changeUser(null);
    accountStatus.textContent='Não foi possível verificar a sessão. Acesso individual encerrado.';render();
   });
   if(epoch===authEpoch)unsubscribeAuth=typeof subscription==='function'?subscription:undefined;
   else if(typeof subscription==='function')subscription();
  }catch{authEpoch++;unsubscribeAuth?.();unsubscribeAuth=undefined;api=undefined;sessionReady=false;authFailed=true;accountStatus.textContent='A conexão com o Google está indisponível.';}
  finally{loading=false;render();}
 }
 async function action(fn){
  if(!api||busy)return;const initialAccount=account;busy=true;render();
  try{await fn();}catch{if(account===initialAccount)find('status').textContent='Não foi possível concluir. Verifique a conexão, o armazenamento e as permissões do navegador.';}
  finally{busy=false;render();}
 }
 function deferredSearch(renderSection){
  let timer;
  return ()=>{clearTimeout(timer);const owner=account;timer=setTimeout(()=>{if(backupDialog.open&&account===owner)renderSection();},180);};
 }
 find('planning-search').oninput=deferredSearch(planning);
 find('planning-export').onclick=()=>{const owner=account;if(!owner)return;try{if(!confirm('Exportar cópia local da agenda e turmas desta conta?')||account!==owner)return;const saved=owner.list('settings').find(r=>r.id==='turmas');const data={agenda:owner.list('agenda'),turmas:saved?JSON.parse(saved.value):[]};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='agenda-turmas.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{find('planning-status').textContent='Não foi possível exportar.';}};
 find('question-search').oninput=deferredSearch(questions);
 find('question-origin').onchange=questions;
 async function saveAccountQuestion(question){
  const owner=account;
  if(!owner||!user)return 'Entre com Google em Minha conta para salvar a questão.';
  if(!navigator.locks)return 'Este navegador não oferece o bloqueio necessário para salvar.';
  if(!question||!['string','number'].includes(typeof question.id)||!String(question.id).trim())return 'Questão inválida.';
  const record={...question,id:String(question.id)};
  if(!confirm('Salvar uma cópia desta questão na biblioteca local da conta conectada?'))return 'Cópia cancelada.';
  const message=await navigator.locks.request('planejaaula-local-import',()=>{
   if(account!==owner)return 'A conta mudou. A questão não foi copiada.';
   if(owner.list('questions').some(item=>item.id===record.id))return 'Esta questão já está na biblioteca desta conta.';
   owner.put('questions',record);
   return 'Questão salva na biblioteca desta conta neste dispositivo.';
  });
  if(account===owner&&backupDialog.open)questions();
  return message;
 }
 window.addEventListener('pa-save-account-question',event=>{
  const detail=event.detail;
  if(detail&&typeof detail==='object')detail.resultado=saveAccountQuestion(detail.questao);
 });
 window.addEventListener('pa-read-account-questions',event=>{
  if(typeof event.detail?.receive!=='function')return;
  if(!account){event.detail.receive(null);return;}
  try{event.detail.receive(account.list('questions'));}
  catch{event.detail.receive(undefined);}
 });
 window.addEventListener('pa-search-account-records',e=>{
  if(!account||typeof e.detail?.receive!=='function')return;
  const owner=account;
  for(const colecao of ['materials','questions']){
   try{e.detail.receive(colecao,owner.list(colecao));}
   catch{e.detail.receive(colecao,null);}
  }
 });
 window.addEventListener('pa-open-search-account-record',e=>{
  const {colecao,id,receive}=e.detail||{};
  if(typeof receive!=='function'||!account||!['materials','questions'].includes(colecao))return;
  try{
   const registro=account.list(colecao).find(item=>item.id===id);
   if(!registro)return;
   openBackup(colecao==='materials'?'library':'questions');
   if(colecao==='materials')mostrarMaterialConta(registro);
   else mostrarQuestaoConta(registro);
   const preview=find(colecao==='materials'?'material-preview':'question-preview');
   preview.tabIndex=-1;preview.focus();
   receive(true);
  }catch{receive(false);}
 });
 window.addEventListener('pa-backup-account',event=>{
  if(!account||!user||typeof event.detail?.receive!=='function')return;
  const owner=account;
  event.detail.receive({uid:user.uid,ativa:()=>account===owner,
   ler:colecao=>owner.list(colecao),adicionar:(colecao,registros)=>owner.adicionarAusentes(colecao,registros)});
 });
 trigger.onclick=()=>open();
 window.addEventListener('pa-bind-new-material',e=>{
  if(typeof e.detail?.receive!=='function')return;
  if(!sessionReady){e.detail.receive(async()=>{throw Error('Sessão ainda não verificada');});return;}
  if(!account)return;
  const owner=account;let expected=null;
  e.detail.receive(async item=>{
   if(account!==owner||!navigator.locks)throw Error('Sessão ou bloqueio indisponível');
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==owner)throw Error('Sessão encerrada');
    const current=owner.list('materials').find(r=>r.id===item.id);
    if((current?JSON.stringify(current):null)!==expected)throw Error('Material alterado');
    owner.put('materials',item);expected=JSON.stringify(item);
   });
  });
 });

 find('retry').onclick=()=>open();
 find('login').onclick=()=>action(()=>api.signIn());
 find('logout').onclick=()=>action(()=>api.signOut());
 find('copy').onclick=()=>action(async()=>{
  const target=account;if(!target)return;
  if(!navigator.locks)throw Error('Bloqueio indisponível');
  const key='planejaaula-teste212-biblioteca-v1';
  const raw=localStorage.getItem(key),records=JSON.parse(raw??'[]');
  if(!Array.isArray(records))throw Error('Biblioteca inválida');
  if(!confirm('Confirma que os materiais desta biblioteca pertencem a você e deseja copiá-los para sua conta?'))return;
  await navigator.locks.request('planejaaula-local-import',()=>{
   if(account!==target||localStorage.getItem(key)!==raw)throw Error('Origem ou sessão alterada');
   const ids=new Set(target.list('materials').map(r=>r.id));
   for(const record of records){
    if(!record||!['string','number'].includes(typeof record.id)||!String(record.id).trim())continue;
    const id=String(record.id);if(ids.has(id))continue;
    target.put('materials',{...record,id});ids.add(id);
   }
  });
  if(account===target)find('status').textContent='Cópias locais atualizadas. Originais preservados.';
 });
 find('copy-questions').onclick=()=>action(async()=>{
  const target=account;if(!target)return;
  if(!navigator.locks)throw Error('Bloqueio indisponível');
  const db=await abrirBanco();let records;
  try{records=await listar(db);}finally{db.close();}
  if(account!==target)return;
  if(!confirm('Foram encontradas '+records.length+' questões. Confirma que são suas e deseja copiar as questões para esta conta?'))return;
  let copied=0;
  try{await navigator.locks.request('planejaaula-local-import',()=>{
   if(account!==target)throw Error('Sessão alterada');
   const ids=new Set(target.list('questions').map(q=>q.id));
   for(const q of records){
    if(!q||!['string','number'].includes(typeof q.id)||!String(q.id).trim())continue;
    const id=String(q.id);if(ids.has(id))continue;
    target.put('questions',{...q,id});ids.add(id);copied++;
   }
  });if(account===target)find('status').textContent=copied+' questões copiadas. Originais preservados.';}
  catch{if(account===target)find('status').textContent='Importação interrompida após '+copied+' cópias. Originais preservados. Tente novamente.';}
 });
 find('copy-planning').onclick=()=>action(async()=>{
  const target=account;if(!target)return;
  const ak='planejaaula-teste212-agenda-v1',tk='planejaaula-teste212-turmas-v1';
  const ar=localStorage.getItem(ak),tr=localStorage.getItem(tk);
  const agenda=JSON.parse(ar??'[]'),classes=JSON.parse(tr??'[]');
  if(!Array.isArray(agenda)||!Array.isArray(classes))throw Error('Origem inválida');
  if(!navigator.locks){find('status').textContent='Navegador sem bloqueio de importação compatível.';return;}
  if(!confirm('Copiar '+agenda.length+' registros de agenda e '+classes.length+' turmas? Confirme que pertencem a você. Turmas já copiadas não serão substituídas.'))return;
  let copied=0, classCopied=false;
  try{
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==target||localStorage.getItem(ak)!==ar||localStorage.getItem(tk)!==tr)throw Error('Origem ou sessão alterada');
    const ids=new Set(target.list('agenda').map(r=>r.id));
    for(const r of agenda){if(!r||!['string','number'].includes(typeof r.id)||!String(r.id).trim())continue;const id=String(r.id);if(ids.has(id))continue;target.put('agenda',{...r,id});ids.add(id);copied++;}
    if(tr!==null&&!target.list('settings').some(r=>r.id==='turmas')){target.put('settings',{id:'turmas',value:tr});classCopied=true;}
   });
   if(account===target)find('status').textContent=copied+' registros de agenda copiados. '+(classCopied?'Turmas copiadas.':'Turmas existentes preservadas ou origem vazia.');
  }catch{if(account===target)find('status').textContent='Importação interrompida após '+copied+' registros de agenda. Originais preservados.';}
 });
 find('copy-preferences').onclick=()=>action(async()=>{
  const target=account;if(!target)return;
  if(!navigator.locks){find('status').textContent='Navegador sem bloqueio compatível.';return;}
  const snapshot=Object.entries(preferences).map(([id,[key]])=>({id,key,value:localStorage.getItem(key)}));
  const available=snapshot.filter(r=>r.value!==null);
  if(!confirm('Copiar '+available.length+' categorias de preferências? Confirme que pertencem a você. Cópias anteriores serão preservadas.'))return;
  let copied=0;
  try{
   await navigator.locks.request('planejaaula-local-import',()=>{
    if(account!==target||snapshot.some(r=>localStorage.getItem(r.key)!==r.value))throw Error('Sessão ou origem alterada');
    const ids=new Set(target.list('settings').map(r=>r.id));
    for(const r of available){if(ids.has(r.id))continue;target.put('settings',{id:r.id,value:r.value});ids.add(r.id);copied++;}
   });
   if(account===target)find('status').textContent=copied+' categorias copiadas. Preferências anteriores preservadas.';
  }catch{if(account===target)find('status').textContent='Importação interrompida após '+copied+' categorias. Originais preservados.';}
 });
 find('close').onclick=()=>dialog.close();
 render();
 open(false);
}
