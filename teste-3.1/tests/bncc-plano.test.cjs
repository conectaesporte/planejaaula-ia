const {test}=require('node:test'),assert=require('node:assert/strict');
require('../modules/bncc-filtro.js');
const base=require('../bncc-curricular-extraida.json');
const refs=(d,t,serie='6º ano - Fundamental')=>BNCCFiltro.sugerir(BNCCFiltro.filtrar(base,d,serie,t),t).map(r=>r[0]);
test('revezamento respeita componente e ano',()=>{
 assert.deepEqual(refs('Educação Física','Corrida de revezamento cooperativa'),['EF67EF03','EF67EF04']);
 assert(!refs('Educação Física','Atletismo','4º ano - Fundamental').includes('EF67EF03'));
 assert.deepEqual(refs('História','Revezamento'),[]);
});
test('temas específicos têm precedência sobre coincidências parciais',()=>{
 assert.deepEqual(refs('Matemática','Frações equivalentes'),['EF06MA07']);
 assert.deepEqual(refs('Ciências','Misturas homogêneas e heterogêneas'),['EF06CI01']);
});
test('não atribui códigos sem base ou com tema genérico',()=>{
 assert.deepEqual(refs('Educação Física','Aula prática com grupos de estudantes'),[]);
 assert.deepEqual(BNCCFiltro.sugerir([],'revezamento'),[]);
 assert.deepEqual(BNCCFiltro.codigos('ef67ef03 EF67EF03, EM13LGG501'),['EF67EF03','EM13LGG501']);
});
