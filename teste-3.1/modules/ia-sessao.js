(() => {
  let session = new AbortController(), activeOwner=null;
  function endSession() {
    const previous = session;
    session = new AbortController();
    previous.abort();
    document.querySelectorAll('[data-ia-uso]').forEach(el=>el.textContent='');
  }
  function sensitive(text){
  const normalized=text.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'');
  return /(?:alun[oa]|estudante|criança|discente)\s*[:=-]?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúãõçâêô]+\b/u.test(normalized)
    || /(?:^|\s)(?:rua|avenida|travessa|av\.)\s+[^\n,]{2,60},?\s+\d+|\b(?:cep|rg|ra|responsável|laudo|diagnóstico|nascimento|celular|whatsapp|nome completo|escola|turma|alun[oa])\s*[:=]\s*\S|\b\d{5}-\d{3}\b|\b\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d\d\b|\b\d{4,5}-\d{4}\b|\b(?:cpf|matrícula)\s+\d|[^\s@]+@[^\s@]+/iu.test(normalized)
    || /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|(?:\+55\s*)?\(?\d{2}\)?[ -]?9?\d{4}[- ]?\d{4}\b|(?:nome do aluno|nome da aluna|matr[ií]cula|cpf|telefone|endere[çc]o residencial)\s*[:=]\s*\S/i.test(normalized);
}
  window.addEventListener('pa-session-generation-change', endSession);
  window.addEventListener('pagehide', endSession);
  function review(text,owner,info){
    return new Promise((resolve,reject)=>{
      if(owner.aborted){reject(Error('Sessão encerrada.'));return;}
      const modal=document.createElement('dialog');
      modal.id='rpIAReview';
      modal.style.cssText='width:min(600px,calc(100vw - 24px));max-height:calc(100dvh - 24px);box-sizing:border-box;overflow:auto;padding:clamp(16px,4vw,28px);border-radius:24px';
      modal.setAttribute('aria-labelledby','rpReviewTitle');
      modal.innerHTML='<h2 id="rpReviewTitle" tabindex="-1">Tudo pronto para criar?</h2><p>Confira o que será enviado à Pipa.</p><section id="rpReviewSummary" aria-label="Seu pedido" style="border:1px solid currentColor;padding:12px;border-radius:14px;overflow-wrap:anywhere"></section><p><strong>Privacidade:</strong> não inclua nomes, escola, diagnósticos ou detalhes que identifiquem estudantes. O filtro pode não detectar tudo.</p><details id="rpReviewDetails" style="margin:12px 0"><summary style="cursor:pointer;padding:8px 0;font-weight:600">Conferir texto completo enviado à IA</summary><p>Este é o texto exato que será enviado, incluindo as instruções da Pipa. Você pode remover dados pessoais aqui.</p><textarea aria-label="Texto para a IA" style="box-sizing:border-box;width:100%;min-height:160px;height:28dvh;resize:vertical" spellcheck="false" autocomplete="off" readonly></textarea><button type="button" class="secondary" id="rpReviewEdit">Editar texto completo</button><p id="rpReviewEdited" hidden>Texto editado. O resumo acima representa o pedido original. Será enviado o texto completo atualizado.</p></details><p role="alert" style="overflow-wrap:anywhere" aria-live="assertive"></p><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px"><button type="button" id="rpReviewSend" class="primary" style="flex:1 1 180px;min-height:48px;white-space:normal">Revisei, gerar com a Pipa</button><button type="button" id="rpReviewCancel" class="secondary" style="flex:1 1 120px;min-height:48px">Voltar e editar</button></div>';
      const field=modal.querySelector('textarea'),cancel=modal.querySelector('#rpReviewCancel'),send=modal.querySelector('#rpReviewSend'),details=modal.querySelector('details'),edit=modal.querySelector('#rpReviewEdit'),alert=modal.querySelector('[role="alert"]');
      field.value=text;
      const summary=modal.querySelector('#rpReviewSummary'),heading=document.createElement('strong');
      heading.textContent=info?.kind||'Material pedagógico';summary.append(heading);
      const labels={disciplina:'Disciplina',serie:'Turma / etapa',conteudo:'Tema',duracao:'Duração',tipo:'Tipo',recursos:'Recursos',observacoes:'Observações',detalhe:'Nível de detalhe',abordagem:'Abordagem',iaObjetivo:'Objetivo',iaInclusao:'Inclusão',iaContexto:'Contexto',iaAvaliacao:'Avaliação',formato:'Formato',dificuldade:'Dificuldade',objetivas:'Questões objetivas',discursivas:'Questões discursivas',bncc:'Referências curriculares',bloom:'Objetivo cognitivo',fonte:'Material didático fornecido',origem:'Material pedagógico de origem'};
      const primary=['disciplina','serie','conteudo','duracao'],rows=Object.entries(info?.fields||{}).filter(([key,value])=>Object.hasOwn(labels,key)&&value!==null&&value!==undefined&&String(value).trim()!=='');
      const addRow=(parent,key,value)=>{const row=document.createElement('p'),label=document.createElement('strong');row.style.cssText='margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere';label.textContent=labels[key]+': ';row.append(label,document.createTextNode(String(value)));parent.append(row);};
      for(const key of primary){const row=rows.find(([k])=>k===key);if(row)addRow(summary,...row);}
      const rest=rows.filter(([k])=>!primary.includes(k));if(rest.length){const more=document.createElement('details'),title=document.createElement('summary');title.textContent='Outras informações do pedido';more.append(title);for(const row of rest)addRow(more,...row);summary.append(more);}
      if(!rows.length){summary.hidden=true;details.open=true;}
      let finished=false;
      const finish=value=>{
        if(finished)return;finished=true;owner.removeEventListener('abort',stop);
        field.value='';modal.remove();
        if(value)resolve(value);else reject(Error('Envio cancelado.'));
      };
      const stop=()=>finish(null);
      modal.onclose=stop;modal.oncancel=e=>{e.preventDefault();stop();};cancel.onclick=stop;
      edit.onclick=()=>{field.readOnly=false;edit.hidden=true;field.focus();};
      field.addEventListener('input',()=>{modal.querySelector('#rpReviewEdited').hidden=false;alert.textContent='';});
      send.onclick=()=>{
        if(!field.value.trim()||field.value.length>5000||sensitive(field.value)){
          details.open=true;alert.textContent=field.value.length>5000?'Reduza o texto para até 5000 caracteres.':!field.value.trim()?'O texto não pode ficar vazio.':'Confira o texto e remova dados pessoais antes de enviar.';
          return;
        }
        finish(field.value);
      };
      if(sensitive(text)){details.open=true;alert.textContent='Confira o texto completo: o filtro identificou possíveis dados pessoais.';}
      owner.addEventListener('abort',stop,{once:true});
      document.body.append(modal);modal.showModal();modal.querySelector('#rpReviewTitle').focus({preventScroll:true});
    });
  }
  async function generate(prompt, owner, reviewInfo) {
    if (owner !== session.signal || owner.aborted) throw new Error('Sessão encerrada.');
    if(activeOwner===owner)throw Error('Uma solicitação já está em andamento. Aguarde a conclusão.');
    activeOwner=owner;
    try{
    prompt=await review(prompt,owner,reviewInfo);
    if(owner.aborted)throw Error('Sessão encerrada.');
    reviewInfo?.onConfirmed?.();
    let token;
    try {
      const {prepareAuth}=await import('../firebase/auth.js');
      const api=await prepareAuth({enabled:true});
      token=await api.generationToken();
    }catch{throw new Error('Não foi possível confirmar sua conta. Confira a conexão e entre novamente.')}
    if(!token || owner.aborted)throw new Error('Entre com sua conta Google de professor para gerar com IA.');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    owner.addEventListener('abort', cancel, {once:true});
    const timeout = setTimeout(cancel, 165000);
    try {
      const res = await fetch('https://planejaaula-api.helisondesouza13.workers.dev/generate', {
        method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+token},
        body:JSON.stringify({prompt,requestId:crypto.randomUUID()}), signal:controller.signal,
        cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
      });
      const data = await res.json();
      if (controller.signal.aborted) throw new DOMException('Cancelado', 'AbortError');
      if (!res.ok || typeof data?.text !== 'string') {
        throw new Error(res.status === 401 ? 'Entre novamente com o Google.' :
          res.status === 403 ? 'Esta conta ainda não foi aprovada para usar a IA.' :
          res.status === 422 ? 'Remova dados pessoais do material.' :
          data?.code === 'DUPLICATE_REQUEST' ? 'Esta solicitação já foi registrada. Nenhuma nova geração foi descontada. Confira o painel de acesso.' :
          data?.code === 'GLOBAL_LIMIT' ? 'O Rede Prof atingiu o limite diário compartilhado. Tente mais tarde. Sua cota pessoal foi preservada.' :
          data?.code === 'QUEUE_FULL' ? 'A fila está cheia. Tente em um minuto. Sua cota pessoal foi preservada.' :
          data?.code === 'DAILY_LIMIT' ? 'Você usou as 5 gerações de hoje. O limite volta à meia-noite de Brasília.' :
          res.status === 429 ? 'Limite de geração atingido. Tente novamente mais tarde.' :
          'Não foi possível gerar o material. Confira os dados e tente novamente.');
      }
      if(Number.isInteger(data.remaining))document.querySelectorAll('[data-ia-uso]').forEach(el=>el.textContent='Gerações restantes hoje: '+data.remaining+' de 5.');
      return data;
    } finally {
      clearTimeout(timeout);
      owner.removeEventListener('abort', cancel);
    }
    }finally{if(activeOwner===owner)activeOwner=null;}
  }
  window.RedeProfIA = Object.freeze({get session(){return session.signal}, generate});
})();
