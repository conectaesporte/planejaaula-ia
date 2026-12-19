const allowedOrigins = new Set(["https://conectaesporte.github.io", "https://redeprof.com.br", "https://www.redeprof.com.br"]);
export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"POST, GET, OPTIONS"};
  const origin = request.headers.get("Origin");
  if (allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(request.method==="GET" && ["/","/health"].includes(url.pathname)) return reply({service:"PlanejaAula API",status:"online",generation:"private-test",revision:"flash-lite-4"});
  if(url.pathname!=="/generate") return reply({error:"Rota inexistente"},404);
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(request.method!=="POST") return reply({error:"Método inválido"},405);
  if(!env.ADMIN_TEST_TOKEN || env.ADMIN_TEST_TOKEN.length<24 || !env.GEMINI_API_KEY) return reply({error:"Configuração privada incompleta"},503);
  const supplied=request.headers.get("Authorization")||"";
  const encoder=new TextEncoder();
  const a=await crypto.subtle.digest("SHA-256",encoder.encode(supplied));
  const b=await crypto.subtle.digest("SHA-256",encoder.encode("Bearer "+env.ADMIN_TEST_TOKEN));
  if(!crypto.subtle.timingSafeEqual(a,b)) return reply({error:"Acesso negado"},401);
  let stage="leitura";
  try {
   const reader=request.body?.getReader(); if(!reader) return reply({error:"Dados ausentes"},400);
   let size=0; const decoder=new TextDecoder(); let raw="";
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>12000){await reader.cancel();return reply({error:"Dados muito extensos"},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
   let data;try{data=JSON.parse(raw);}catch{return reply({error:"JSON inválido"},400);}
   if(typeof data?.prompt!=="string" || !data.prompt.trim() || data.prompt.length>5000) return reply({error:"Informe o conteúdo da aula"},400);
   stage="conexão Gemini";
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),90000);
   try {
   let result;
   for(let attempt=0;attempt<2;attempt++){
   result=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:"Você é um assistente pedagógico brasileiro. Crie planos de aula em português com objetivos, metodologia com tempos, recursos, avaliação e adaptações inclusivas. Sugira alinhamento à BNCC sem inventar códigos de habilidades. Não solicite dados pessoais de estudantes."}]},contents:[{parts:[{text:data.prompt}]}],generationConfig:{maxOutputTokens:2048}}),signal:controller.signal});
   if(result.status!==503 || attempt===1)break;
   await result.body?.cancel();
   await new Promise(resolve=>setTimeout(resolve,1500));
   }
   if(result.status===503)return reply({error:"Gemini temporariamente indisponível. Tente novamente em alguns minutos."},503);
   if(!result.ok)return reply({error:result.status===429?"Limite do Gemini atingido":"Gemini retornou HTTP "+result.status,upstreamStatus:result.status},result.status===429?429:502);
   stage="resposta Gemini";
   const json=await result.json();const text=json.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||"").join("\n");
   if(!text)return reply({error:"Nenhum conteúdo retornado"},502);
   return reply({text});
   } finally {clearTimeout(timer);}
  }catch(e){if(e?.name==="AbortError"||e?.name==="TimeoutError")return reply({error:"Gemini não respondeu em 90 segundos. Tente novamente mais tarde."},504);const kind=["TypeError","AbortError","TimeoutError","SyntaxError","Error"].includes(e?.name)?e.name:"Erro";return reply({error:"Falha na etapa "+stage+" ("+kind+")"},502);}
 }
};
