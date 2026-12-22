import {teacher,sensitive,manage,globalQuota} from './access.mjs';
export {GlobalQuota} from './global.mjs';
export {StaffDirectory} from './directory.mjs';
export {TeacherQuota} from './access.mjs';
const allowedOrigins = new Set(["https://planejaaula-ia.web.app","https://conectaesporte.github.io", "https://redeprof.com.br", "https://www.redeprof.com.br"]);
export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"POST, GET, OPTIONS"};
  const origin = request.headers.get("Origin");
  if (allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(request.method==="GET" && ["/","/health"].includes(url.pathname)) return reply({service:"PlanejaAula API",status:"online",generation:"approved-google",revision:"global-400-v2"});
  // Branch previews are health-only, even if a secret is provisioned accidentally.
  if(env.REDEPROF_PREVIEW==="1")return reply({error:"Prévia isolada: somente verificação de saúde"},503);
  if(!["/generate","/access","/admin"].includes(url.pathname)) return reply({error:"Rota inexistente"},404);
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(request.method!=="POST") return reply({error:"Método inválido"},405);
  if(url.pathname!=="/generate"){
    try{return await manage(request,env,reply)}catch{return reply({error:"Serviço indisponível"},503)}
  }
  if(!env.GEMINI_API_KEY||!env.TEACHER_QUOTA)return reply({error:'Serviço indisponível'},503);
  const access=await teacher(request,env);
  if(access.status!==200)return reply({error:'Acesso à IA indisponível'},access.status);
  let stage="leitura";
  try {
   const reader=request.body?.getReader(); if(!reader) return reply({error:"Dados ausentes"},400);
   let size=0; const decoder=new TextDecoder(); let raw="";
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>12000){await reader.cancel();return reply({error:"Dados muito extensos"},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
   let data;try{data=JSON.parse(raw);}catch{return reply({error:"JSON inválido"},400);}
   if(typeof data?.prompt!=="string" || !data.prompt.trim() || data.prompt.length>5000) return reply({error:"Informe o conteúdo da aula"},400);
   if(sensitive(data.prompt))return reply({error:'Retire os dados pessoais.',code:'PRIVACY'},422);
   const quota=await globalQuota(env).fetch('https://quota.internal/',{method:'POST',body:JSON.stringify({uid:access.uid,reserve:true})});
   if(!quota.ok)return reply({error:'Cota indisponível'},503);
   const {allowed,remaining,code}=await quota.json();
   if(!allowed)return reply({error:'Limite de uso atingido',code},429);
   if(request.signal.aborted)return reply({error:'Cancelado'},408);
   const check=await teacher(request,env);
   if(check.status!==200)return reply({error:'Confirme seu acesso'},check.status);
   headers['X-Remaining-Generations']=String(remaining);
   headers['Access-Control-Expose-Headers']='X-Remaining-Generations';
   stage="conexão Gemini";
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),90000);
   try {
   const result=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:"Você é um assistente pedagógico brasileiro. Crie planos de aula em português com objetivos, metodologia com tempos, recursos, avaliação e adaptações inclusivas. Sugira alinhamento à BNCC sem inventar códigos de habilidades. Não solicite dados pessoais de estudantes."}]},contents:[{parts:[{text:data.prompt}]}],generationConfig:{maxOutputTokens:2048}}),signal:controller.signal});
   if(result.status===503)return reply({error:"Gemini temporariamente indisponível. Tente novamente em alguns minutos."},503);
   if(!result.ok)return reply({error:result.status===429?"Limite do Gemini atingido":"Gemini retornou HTTP "+result.status,upstreamStatus:result.status},result.status===429?429:502);
   stage="resposta Gemini";
   const json=await result.json();const text=json.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||"").join("\n");
   if(!text)return reply({error:"Nenhum conteúdo retornado"},502);
   return reply({text,remaining});
   } finally {clearTimeout(timer);}
  }catch(e){if(e?.name==="AbortError"||e?.name==="TimeoutError")return reply({error:"Gemini não respondeu em 90 segundos. Tente novamente mais tarde."},504);const kind=["TypeError","AbortError","TimeoutError","SyntaxError","Error"].includes(e?.name)?e.name:"Erro";return reply({error:"Falha na etapa "+stage+" ("+kind+")"},502);}
 }
};
