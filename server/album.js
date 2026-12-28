// Журнал со стикерами, который видят другие: принимаем только известные поля, числа в границах, наклеено не больше, чем есть.
import { readFileSync } from 'node:fs';
const mod = { exports: {} };
new Function('module', readFileSync(new URL('../public/album-core.js', import.meta.url), 'utf8'))(mod);   // те же правила, что и в телефоне
const { places } = mod.exports;
export function cleanAlbum(b) {
  const src = b && typeof b === 'object' && b.have && typeof b.have === 'object' ? b.have : {}, have = {};
  for (const [id, n] of Object.entries(src).slice(0, 200)) { const v = Math.floor(+n); if (/^[a-z0-9]{2,10}$/.test(id) && v > 0) have[id] = Math.min(999, v); }
  const left = { ...have };
  return { have, place: places(b?.place).filter(s => left[s.s] > 0 && left[s.s]--) };
}
