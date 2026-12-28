const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(fetch){
 const window=new EventTarget(),fields={a:{textContent:'teste'},b:{textContent:'teste'}};
 const context={window,document:{querySelectorAll:()=>Object.values(fields)},prepareAuth:async()=>({generationToken:async()=>'ficticio'}),fetch,crypto:require('node:crypto').webcrypto,AbortController,setTimeout,clearTimeout,DOMException};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../modules/ia-sessao.js','utf8').replace('await review(prompt,owner,reviewInfo)','prompt').replace("await import('../firebase/auth.js')",'{prepareAuth:globalThis.prepareAuth}'),context);
 return {window,fields,ia:window.RedeProfIA};
}
for(const event of ['pagehide','pa-session-generation-change']){
 test(event+' limpa os indicadores e cancela chamadas pendentes',async()=>{
 let options,finish;
 const {window,fields,ia}=setup((url,opt)=>{options=opt;return new Promise(resolve=>{finish=resolve})});
 const session=ia.session,result=ia.generate('aula',session);
 await new Promise(r=>setImmediate(r));window.dispatchEvent(new Event(event));
 assert.equal(fields.a.textContent,'');assert.equal(fields.b.textContent,'');assert(options.signal.aborted);
 finish({ok:true,json:async()=>({text:'resultado antigo'})});
 await assert.rejects(result,{name:'AbortError'});
 assert.notEqual(session,ia.session);await assert.rejects(ia.generate('outra',session),/encerrada/);
 });
}
test('uma chamada normal preserva o conteúdo e restringe o envio',async()=>{
 const {ia}=setup(async(url,o)=>{
 assert.equal(new URL(url).protocol,'https:');assert.equal(o.cache,'no-store');assert.equal(o.credentials,'omit');
 assert.equal(o.redirect,'error');assert.equal(o.referrerPolicy,'no-referrer');
 const body=JSON.parse(o.body);assert.equal(body.prompt,'aula');assert.match(body.requestId,/^[0-9a-f-]{36}$/);return {ok:true,json:async()=>({text:'ok'})};
 });
 assert.equal((await ia.generate('aula',ia.session)).text,'ok');
});
test('erro do serviço não aparece na mensagem',async()=>{
 const {ia}=setup(async()=>({ok:false,status:401,json:async()=>({error:'detalhes internos'})}));
 await assert.rejects(ia.generate('aula',ia.session),e=>e.message.includes('Google')&&!e.message.includes('internos'));
});

test('protege contra chamadas simultâneas de plano e questões na mesma sessão',async()=>{
 let finish,calls=0;
 const {ia}=setup((url,o)=>{calls++;return new Promise(r=>{finish=r})});
 const first=ia.generate('aula',ia.session);
 await new Promise(r=>setImmediate(r));
 await assert.rejects(ia.generate('questões',ia.session),/andamento/);
 assert.equal(calls,1);
 finish({ok:true,json:async()=>({text:'resultado'})});
 assert.equal((await first).text,'resultado');
});
test('cada nova geração deliberada tem id novo; resposta duplicada não faz reenvio',async()=>{
 const ids=[];
 const {ia}=setup(async(url,o)=>{
  ids.push(JSON.parse(o.body).requestId);
  return {ok:false,status:409,json:async()=>({code:'DUPLICATE_REQUEST'})};
 });
 await assert.rejects(ia.generate('aula',ia.session),/Nenhuma nova geração/);
 assert.equal(ids.length,1);
 await assert.rejects(ia.generate('aula',ia.session),/Nenhuma nova geração/);
 assert.equal(ids.length,2);assert.notEqual(ids[0],ids[1]);
});
