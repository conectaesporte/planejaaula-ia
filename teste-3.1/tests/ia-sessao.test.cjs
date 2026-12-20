const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(fetch){
 const window=new EventTarget(),fields={a:{textContent:'teste'},b:{textContent:'teste'}};
 const context={window,document:{querySelectorAll:()=>Object.values(fields)},prepareAuth:async()=>({generationToken:async()=>'ficticio'}),fetch,AbortController,setTimeout,clearTimeout,DOMException};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../modules/ia-sessao.js','utf8').replace('await review(prompt,owner)','prompt').replace("await import('../firebase/auth.js')",'{prepareAuth:globalThis.prepareAuth}'),context);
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
 assert.deepEqual(JSON.parse(o.body),{prompt:'aula'});return {ok:true,json:async()=>({text:'ok'})};
 });
 assert.equal((await ia.generate('aula',ia.session)).text,'ok');
});
test('erro do serviço não aparece na mensagem',async()=>{
 const {ia}=setup(async()=>({ok:false,status:401,json:async()=>({error:'detalhes internos'})}));
 await assert.rejects(ia.generate('aula',ia.session),e=>e.message.includes('Google')&&!e.message.includes('internos'));
});
