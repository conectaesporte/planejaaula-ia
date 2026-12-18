import {abrirBanco,listar,adicionarQuestoesAusentes} from './questoes-db.js';
// Explicitly attribute only selected records. Source records are never changed.
const bankNames=['planejaaula-teste212-questoes-v1','planejaaula-questoes-v1'];
const labels={materials:'Materiais',agenda:'Agenda',turmas:'Turmas',documento:'Preferências de documentos e logotipo',perfil:'Disciplina do perfil',tema:'Tema',visao:'Visualização',favoritos:'Temas favoritos',intensidade:'Intensidade visual',animacao:'Animações',discoverFavorites:'Oportunidades favoritas',discoverInterests:'Interesses',vozConsentimento:'Permissão de voz'};
const claimKey='planejaaula-migracao-legado-v1';
const text=(v)=>String(v??'').slice(0,100);
function claims(){const raw=localStorage.getItem(claimKey);if(raw===null)return {};const x=JSON.parse(raw);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Registro de titularidade inválido.');return x;}
function claimId(source,id){return JSON.stringify([source,String(id)]);}
async function readBank(name){const db=await abrirBanco(name);try{return await listar(db);}finally{db.close();}}
async function listLegacy(){
 const rows=[],corrupt=[];
 for(const entry of RedeProfDados.legacySummary(localStorage)){
  if(['materials','agenda','turmas'].includes(entry.field)){
   try{const data=JSON.parse(entry.raw);if(!Array.isArray(data)||data.some(r=>!r||typeof r.id!=='string'||!r.id)||new Set(data.map(r=>r.id)).size!==data.length)throw Error();
    for(const r of data){
     if(entry.field==='materials'&&(!r.dados||typeof r.html!=='string')||entry.field==='turmas'&&(typeof r.serie!=='string'||typeof r.letra!=='string')||entry.field==='agenda'&&(typeof r.data!=='string'||typeof r.assunto!=='string'))throw Error();
    }
    rows.push(...data.map(r=>({source:entry.key,field:entry.field,id:r.id,value:r,raw:entry.raw,label:text(entry.field==='materials'?r.dados.conteudo:entry.field==='turmas'?[r.serie,r.letra,r.disciplina].join(' · '):[r.data,r.assunto].join(' · '))})));
   }catch{corrupt.push(labels[entry.field]);}
  }else if(entry.field!=='vozConsentimento')rows.push({source:entry.key,field:entry.field,id:'setting',value:entry.raw,raw:entry.raw,label:labels[entry.field]});
 }
 const available=typeof indexedDB.databases==='function'?new Set((await indexedDB.databases()).map(d=>d.name)):null;
 for(const name of bankNames){if(available&&!available.has(name))continue;try{const records=await readBank(name);for(const q of records){if(!q||!['string','number'].includes(typeof q.id)||typeof q.enunciado!=='string'){corrupt.push('Questões inválidas');continue;}
 rows.push({source:name,field:'questions',id:String(q.id),value:q,label:text(q.enunciado)});}}catch{corrupt.push('Banco de questões '+name);}}
 return {rows,corrupt};
}
export async function abrirMigracaoLegada({uid,active,refresh}){
 if(!uid||!active()||!navigator.locks)return;
 if(!confirm('Revise somente registros antigos que sejam seus. Os originais ficarão preservados. Deseja abrir a seleção de dados legados deste navegador?'))return;
 const target=RedeProfDados.current();if(target.uid!==uid)return;
 const d=document.createElement('dialog');d.setAttribute('aria-label','Migração assistida de dados antigos');d.style.cssText='width:min(680px,94vw);max-height:86dvh;overflow:auto;padding:20px';
 const title=document.createElement('h2');title.textContent='Migrar meus dados antigos';
 const intro=document.createElement('p');intro.textContent='Selecione apenas os itens que pertencem a você. Dados já associados a outra conta não aparecem. Nenhum original será excluído; conflitos não serão sobrescritos. Selecione também as turmas e materiais vinculados aos agendamentos.';
 const list=document.createElement('div'),status=document.createElement('p');status.setAttribute('role','status');
 const confirmLabel=document.createElement('label'),check=document.createElement('input');check.type='checkbox';confirmLabel.append(check,document.createTextNode(' Confirmo que os itens selecionados pertencem à minha conta.'));
 const apply=document.createElement('button');apply.type='button';apply.textContent='Copiar itens selecionados';apply.disabled=true;
 const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.onclick=()=>d.close();
 const controls=document.createElement('div');controls.className='actions';controls.append(apply,close);d.append(title,intro,list,confirmLabel,status,controls);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 let selection=[],working=false;const valid=()=>active()&&RedeProfDados.current()===target&&d.open;
 const update=()=>{apply.disabled=working||!check.checked||!selection.some(x=>x.input.checked);};check.onchange=update;
 try{
  const {rows,corrupt}=await listLegacy();if(!valid())return;const known=claims();const available=rows.filter(x=>!Object.hasOwn(known,claimId(x.source,x.id))||known[claimId(x.source,x.id)]===uid);
  for(const field of [...new Set(available.map(x=>x.field))]){
   const section=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=labels[field]||'Questões';section.append(legend);
   for(const row of available.filter(x=>x.field===field)){
    const l=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.style.width='auto';input.onchange=update;l.style.display='block';l.append(input,document.createTextNode(' '+(row.label||'Registro antigo')));section.append(l);selection.push({row,input});
   }
   list.append(section);
  }
  status.textContent=available.length+' itens disponíveis para revisão.'+(corrupt.length?' Origens inválidas preservadas: '+[...new Set(corrupt)].join(', ')+'.':'');update();
 }catch{status.textContent='Não foi possível ler os registros antigos. Nenhum original foi alterado.';return;}
 apply.onclick=async()=>{
  if(!valid()||!check.checked||working)return;const rows=selection.filter(x=>x.input.checked).map(x=>x.row);if(!rows.length)return;
  working=true;update();close.disabled=true;let copied=0,skipped=0,conflict=0;
  try{
   await navigator.locks.request('redeprof-migracao-legado-v1',async()=>{
    if(!valid())throw Error('Sessão alterada');
    const own=claims(),currentRecords={};
    for(const bank of [...new Set(rows.filter(x=>x.field==='questions').map(x=>x.source))])currentRecords[bank]=await readBank(bank);
    if(!valid())throw Error('Sessão alterada');
    for(const row of rows){
     if(row.field==='questions'){const current=currentRecords[row.source].find(x=>String(x.id)===row.id);if(JSON.stringify(current)!==JSON.stringify(row.value))throw Error('Origem mudou. Abra a seleção novamente.');}
     else if(localStorage.getItem(row.source)!==row.raw)throw Error('Origem mudou. Abra a seleção novamente.');
    }
    // Process linked records first, preserving selected IDs and the destination on conflict.
    const order={turmas:0,materials:1,agenda:2,questions:3};
    for(const row of rows.sort((a,b)=>(order[a.field]??4)-(order[b.field]??4))){
     if(!valid())throw Error('Sessão alterada');
     const token=claimId(row.source,row.id);if(Object.hasOwn(own,token)&&own[token]!==uid){skipped++;continue;}
     const ownItem=()=>{own[token]=uid;localStorage.setItem(claimKey,JSON.stringify(own));};
     if(row.field==='questions'){
      const db=await abrirBanco(target.db);try{if(!valid())throw Error('Sessão alterada');const existing=await listar(db);if(!valid())throw Error('Sessão alterada');
       const item={...row.value,id:String(row.value.id)},old=existing.find(q=>String(q.id)===row.id);
       if(old&&JSON.stringify({...old,id:String(old.id)})!==JSON.stringify(item)){conflict++;continue;}
       ownItem();if(old){skipped++;continue;}copied+=await adicionarQuestoesAusentes(db,[item]);
      }finally{db.close();}continue;
     }
     const raw=target.get(row.source);
     if(['materials','turmas','agenda'].includes(row.field)){
      let records=raw===null?[]:JSON.parse(raw);if(row.field==='agenda'){
       const t=target.list('planejaaula-teste212-turmas-v1'),m=target.list('planejaaula-teste212-biblioteca-v1');
       // Do not silently reconnect an old appointment to a different record with an identical ID.
       function linkSafe(id,records,key){
        if(!id)return true;
        const current=records.find(x=>x.id===id);if(!current)return false;
        const raw=localStorage.getItem(key);if(raw===null)return true;
        try{const original=JSON.parse(raw).find(x=>x?.id===id);return !original||RedeProfDados.mergeRows([current],[original]).conflicts===0;}catch{return false;}
       }
       if(!linkSafe(row.value.turma,t,'planejaaula-teste212-turmas-v1')||!linkSafe(row.value.material,m,'planejaaula-teste212-biblioteca-v1')){conflict++;continue;}
      }
      const plan=RedeProfDados.mergeRows(records,[row.value]);if(plan.conflicts){conflict++;continue;}
      ownItem();if(!plan.copied){skipped++;continue;}target.set(row.source,JSON.stringify(plan.next));copied++;
     }else{
      if(raw!==null&&raw!==row.value){conflict++;continue;}ownItem();if(raw===row.value){skipped++;continue;}target.set(row.source,row.value);copied++;
     }
    }
   });
   if(valid()){refresh?.();status.textContent=copied+' copiado(s), '+skipped+' já existente(s) ou indisponível(is), '+conflict+' conflito(s) ou vínculo(s) pendente(s). Originais preservados.';for(const x of selection)x.input.checked=false;check.checked=false;}
  }catch(e){if(valid()){refresh?.();status.textContent='Interrompido após '+copied+' cópia(s). '+e.message+' Originais preservados; repita após conferir.';}}
  finally{working=false;close.disabled=false;update();}
 };
}
