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
      const labels={disciplina:'Disciplina',serie:'Turma / etapa',conteudo:'Tema',duracao:'Duração (min)',tipo:'Tipo',recursos:'Recursos',observacoes:'Observações',detalhe:'Nível de detalhe',abordagem:'Abordagem',iaObjetivo:'Objetivo',iaInclusao:'Inclusão',iaContexto:'Contexto',iaAvaliacao:'Avaliação',formato:'Formato',dificuldade:'Dificuldade',objetivas:'Questões objetivas',discursivas:'Questões discursivas',bncc:'Referências curriculares',bloom:'Objetivo cognitivo',fonte:'Material didático fornecido',fonteModo:'Uso do material',origem:'Trecho do material pedagógico de origem',evitar:'Questões anteriores para evitar repetições'};
      const primary=['disciplina','serie','conteudo','duracao','tipo'],rows=Object.entries(info?.fields||{}).filter(([key,value])=>Object.hasOwn(labels,key)&&value!==null&&value!==undefined&&String(value).trim()!=='');
      if(!rows.length){reject(Error('Não foi possível conferir os dados do pedido. Volte e tente novamente.'));return;}
      const modal=document.createElement('dialog');
      modal.id='rpIAReview';
      modal.style.cssText='width:min(600px,calc(100vw - 24px));max-height:calc(100dvh - 24px);box-sizing:border-box;overflow:auto;padding:clamp(16px,4vw,28px);border-radius:24px';
      modal.setAttribute('aria-labelledby','rpReviewTitle');
      modal.innerHTML='<h2 id="rpReviewTitle" tabindex="-1">Tudo pronto para criar?</h2><p>Confira os dados pedagógicos do seu pedido.</p><section id="rpReviewSummary" aria-label="Seu pedido" style="background:var(--soft,transparent);border:1px solid var(--border,currentColor);padding:12px;border-radius:14px;overflow-wrap:anywhere"></section><p><strong>Privacidade:</strong> não inclua nomes, escola, diagnósticos ou detalhes que identifiquem estudantes. O filtro pode não detectar tudo. Volte para corrigir os dados, se necessário.</p><p role="alert" style="overflow-wrap:anywhere" aria-live="assertive"></p><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px"><button type="button" id="rpReviewSend" class="primary" style="flex:1 1 180px;min-height:48px;white-space:normal">Revisei, gerar com a Pipa</button><button type="button" id="rpReviewCancel" class="secondary" style="flex:1 1 120px;min-height:48px">Voltar e editar</button></div>';
      const cancel=modal.querySelector('#rpReviewCancel'),send=modal.querySelector('#rpReviewSend'),alert=modal.querySelector('[role="alert"]');
      const summary=modal.querySelector('#rpReviewSummary'),heading=document.createElement('strong');
      heading.textContent=info?.kind||'Material pedagógico';summary.append(heading);
      const addRow=(parent,key,value)=>{const row=document.createElement('p'),label=document.createElement('strong');row.dataset.reviewField=key;row.style.cssText='margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere';label.textContent=labels[key]+': ';row.append(label,document.createTextNode(String(value)));parent.append(row);};
      for(const key of primary){const row=rows.find(([k])=>k===key);if(row)addRow(summary,...row);}
      const rest=rows.filter(([k])=>!primary.includes(k));let more;
      if(rest.length){more=document.createElement('details');more.id='rpReviewDetails';const title=document.createElement('summary');title.textContent='Outros dados pedagógicos';title.style.cssText='cursor:pointer;padding:8px 0;font-weight:600';more.append(title);for(const row of rest)addRow(more,...row);summary.append(more);}
      const flagged=rows.filter(([,value])=>sensitive(String(value))).map(([key])=>key);
      const blocked=()=>!text.trim()||text.length>5000||sensitive(text)||flagged.length>0;
      const warn=()=>{
        if(more)more.open=true;
        send.disabled=true;
        alert.textContent=text.length>5000?'O pedido está muito extenso. Volte e reduza os dados.':!text.trim()?'O pedido está vazio. Volte e preencha os dados.':'Possíveis dados pessoais identificados'+(flagged.length?' em: '+flagged.map(k=>labels[k]).join(', '):'')+'. Volte e remova essas informações antes de criar.';
      };
      let finished=false;
      const finish=value=>{
        if(finished)return;finished=true;owner.removeEventListener('abort',stop);modal.remove();
        if(value)resolve(text);else reject(Error('Envio cancelado.'));
      };
      const stop=()=>finish(false);
      modal.onclose=stop;modal.oncancel=e=>{e.preventDefault();stop();};cancel.onclick=stop;
      send.onclick=()=>{if(blocked()){warn();return;}finish(true);};
      if(blocked())warn();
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
