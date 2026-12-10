// Lists English strings used by the cookie banner and the Privacy notice that have no French or
// Arabic translation yet in src/i18n/ui.fr.json / ui.ar.json.   node tools/missing-strings.mjs
import { readFileSync } from 'node:fs';
import { privacySections, storageRows } from '../src/data/privacy.js';

const strings = new Set();
for (const f of ['src/components/CookieBanner.jsx', 'src/components/Privacy.jsx']) {
  for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) strings.add(m[1].replace(/\\'/g, "'"));
}
for (const deployment of [{ server: true, remoteGuide: true, statistics: true }, {}]) {
  for (const s of privacySections(deployment)) {
    strings.add(s.title);
    for (const b of s.blocks) {
      if (b.p) strings.add(b.p);
      for (const item of b.items || []) strings.add(item);
    }
  }
  for (const r of storageRows(deployment)) [r.name, r.use, r.kind].forEach((x) => strings.add(x));
}
const fr = JSON.parse(readFileSync('src/i18n/ui.fr.json', 'utf8'));
const ar = JSON.parse(readFileSync('src/i18n/ui.ar.json', 'utf8'));
const missing = [...strings].filter((s) => !(s in fr) || !(s in ar));
console.log(JSON.stringify(missing, null, 1));
