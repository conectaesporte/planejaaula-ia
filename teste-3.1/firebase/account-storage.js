// Experimental adapter only. Never use a legacy key or silently import local data.
// Namespaces prevent accidental mixing; browser storage is not a security boundary.
const collections = new Set(['materials','questions','agenda','settings']);
export function createAccountStorage({uid, storage = globalThis.localStorage} = {}) {
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 128) throw new Error('Conta inválida.');
  const prefix = 'planejaaula-account-v1:' + encodeURIComponent(uid) + ':';
  let active = true;
  function key(collection) {
    if (!active) throw new Error('Sessão encerrada.');
    if (!collections.has(collection)) throw new Error('Coleção inválida.');
    return prefix + collection;
  }
  function read(collection) {
    const raw = storage.getItem(key(collection));
    if (raw === null) return [];
    const records = JSON.parse(raw);
    if (!Array.isArray(records) || records.some(r => !r || typeof r.id !== 'string' || !r.id)) throw new Error('Dados locais inválidos; não serão sobrescritos.');
    return records;
  }
  function write(collection, records) {
    storage.setItem(key(collection), JSON.stringify(records));
  }
  return Object.freeze({
    list(collection) { return read(collection); },
    put(collection, record) {
      if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Registro inválido.');
      const records = read(collection);
      const index = records.findIndex(r => r.id === record.id);
      if (index < 0) records.push(record); else records[index] = record;
      write(collection, records);
    },
    adicionarAusentes(collection, incoming) {
      const records = read(collection);
      const ids = new Set(records.map(record => record.id));
      let added = 0;
      for (const record of incoming) {
        if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Registro inválido.');
        if (ids.has(record.id)) continue;
        records.push(record);
        ids.add(record.id);
        added++;
      }
      if (added) write(collection, records);
      return added;
    },
    importMissingMaterials(incoming) {
      if (!Array.isArray(incoming) || incoming.length > 20) throw new Error('Página inválida.');
      const records = read('materials'), ids = new Set(records.map(r => r.id));
      let added=0, skipped=0;
      for (const record of incoming) {
        if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Registro inválido.');
        if (ids.has(record.id)) { skipped++; continue; }
        records.push(record); ids.add(record.id); added++;
      }
      if (added) write('materials', records);
      return {added, skipped};
    },
    replaceMaterialWithBackup(record, expected) {
      if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Registro inválido.');
      const records = read('materials');
      const index = records.findIndex(r => r.id === record.id);
      if (index < 0 || JSON.stringify(records[index]) !== expected) throw new Error('Material alterado; tente novamente.');
      const previous = records[index];
      const backupId = globalThis.crypto.randomUUID();
      if (records.some(r => r.id === backupId)) throw new Error('Identificador duplicado.');
      records.push({...previous, id: backupId, localRevisionOf: record.id, localRevisionAt: new Date().toISOString(), tituloIndividual: String(previous.tituloIndividual || previous.dados?.conteudo || previous.id) + ' (versão anterior)'});
      records[index] = record;
      write('materials', records);
    },
    remove(collection, id) { write(collection, read(collection).filter(r => r.id !== id)); },
    close() { active = false; }
  });
}
