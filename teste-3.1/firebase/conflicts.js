// Pure planning only: no storage mutations or network calls.
function canonical(value){
 if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)))return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 throw Error('Formato de registro inválido.');
}
function validate(record){
 if(!record||typeof record.id!=='string'||!record.id.trim())throw Error('Registro inválido.');
 canonical(record);
 return record;
}
export function classify(local,remote){
 if(local==null&&remote==null)return 'empty';
 if(local==null){validate(remote);return 'remote-only';}
 if(remote==null){validate(local);return 'local-only';}
 validate(local);validate(remote);
 if(local.id!==remote.id)throw Error('Identificadores diferentes.');
 return canonical(local)===canonical(remote)?'identical':'conflict';
}
export function planResolution({local,remote,choice,confirmed=false,newId}={}){
 if(confirmed!==true)throw Error('Confirmação explícita necessária.');
 if(classify(local,remote)!=='conflict')throw Error('Não há conflito para resolver.');
 const copy=r=>JSON.parse(canonical(r));
 const expected={local:copy(local),remote:copy(remote)};
 if(choice==='local')return {choice,expected,local:copy(local),remote:copy(local)};
 if(choice==='remote')return {choice,expected,local:copy(remote),remote:copy(remote)};
 if(choice==='both'){
  if(typeof newId!=='string'||!newId.trim()||newId===local.id||newId.includes('/'))throw Error('Novo identificador inválido.');
  return {choice,expected,local:copy(remote),remote:copy(remote),additional:{...copy(local),id:newId}};
 }
 throw Error('Escolha inválida.');
}
export function stillCurrent(plan,local,remote){
 return classify(plan.expected.local,local)==='identical'&&classify(plan.expected.remote,remote)==='identical';
}
