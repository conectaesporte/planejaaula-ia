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
  function review(text,owner){
    return new Promise((resolve,reject)=>{
      const modal=document.createElement('dialog');
      modal.style.cssText='width:min(640px,94vw);max-height:90dvh;overflow:auto';
      modal.setAttribute('aria-labelledby','rpReviewTitle');
      modal.innerHTML='<h2 id="rpReviewTitle">Revise antes de enviar à IA</h2><p>Este é o texto completo. Remova nomes, escola, diagnósticos e detalhes que permitam reconhecer estudantes. O filtro pode não detectar tudo.</p><textarea aria-label="Texto para a IA" style="width:100%;height:36dvh" spellcheck="false" autocomplete="off"></textarea><p role="alert"></p><button type="button" class="secondary">Cancelar</button> <button type="button" class="primary">Revisei e quero enviar</button>';
      const field=modal.querySelector('textarea'),[cancel,send]=modal.querySelectorAll('button');
      field.value=text;
      let finished=false;
      const finish=value=>{
        if(finished)return;finished=true;
        owner.removeEventListener('abort',stop);
        field.value='';modal.remove();
        if(value)resolve(value);else reject(Error('Envio cancelado.'));
      };
      const stop=()=>finish(null);
      modal.onclose=stop;cancel.onclick=stop;
      send.onclick=()=>{
        if(!field.value.trim()||sensitive(field.value)){
          modal.querySelector('p[role]').textContent='Confira o texto e remova dados pessoais antes de enviar.';
          return;
        }
        finish(field.value);
      };
      owner.addEventListener('abort',stop,{once:true});
      document.body.append(modal);modal.showModal();
    });
  }
  async function generate(prompt, owner) {
    if (owner !== session.signal || owner.aborted) throw new Error('Sessão encerrada.');
    if(activeOwner===owner)throw Error('Uma solicitação já está em andamento. Aguarde a conclusão.');
    activeOwner=owner;
    try{
    prompt=await review(prompt,owner);
    if(owner.aborted)throw Error('Sessão encerrada.');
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
