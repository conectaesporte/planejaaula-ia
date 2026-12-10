import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const release = JSON.parse(read('release.json'));
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (release.channel !== 'beta' || !version.test(release.version)) {
  throw new Error('Informe uma versão Beta no formato MAJOR.MINOR.PATCH.');
}

const targets = [
  ['index.html', /(<span class="version">)TESTE ISOLADO · BETA [\d.]+(<\/span>)/g,
    (_, start, end) => start + 'TESTE ISOLADO · BETA ' + release.version + end],
  ['sw.js', /^const CACHE=PREFIX\+'[^']+';$/gm,
    () => "const CACHE=PREFIX+'build-" + release.version + "';"],
];

const updates = targets.map(([path, marker, replace]) => {
  const original = read(path);
  if ([...original.matchAll(marker)].length !== 1) {
    throw new Error('Marcador de versão ausente ou duplicado em ' + path);
  }
  return { path, original, generated: original.replace(marker, replace) };
});

if (process.argv.includes('--check')) {
  for (const {path, original, generated} of updates) {
    if (original !== generated) throw new Error('Versão divergente em ' + path);
  }
} else {
  for (const {path, original, generated} of updates) {
    if (original !== generated) writeFileSync(new URL(path, root), generated);
  }
}
console.log('PlanejaAula IA Beta ' + release.version);
