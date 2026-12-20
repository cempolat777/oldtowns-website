// Repairs double-encoded (mojibake) text in src/data/videos.json and fills in
// missing city/country when the title names exactly one known city.
//   node scripts/repair-text-and-cities.mjs          (dry run)
//   node scripts/repair-text-and-cities.mjs --write
import fs from 'node:fs';

const FILE = new URL('../src/data/videos.json', import.meta.url);
const WRITE = process.argv.includes('--write');
const raw = fs.readFileSync(FILE, 'utf8');
const indent = raw.startsWith('[\n  ') ? 2 : raw.startsWith('[\n\t') ? '\t' : 0;
const videos = JSON.parse(raw);

// ---- 1. mojibake ---------------------------------------------------------
const CP1252 = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86,
  0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c,
  0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f
};
const CONT = '[\\u0080-\\u00BF' + Object.keys(CP1252).map((c) => '\\u' + Number(c).toString(16).padStart(4, '0')).join('') + ']';
const RUN = new RegExp('[\\u00C2-\\u00F4]' + CONT + '{1,3}', 'g');
const decoder = new TextDecoder('utf-8', { fatal: true });

function toByte(ch) {
  const c = ch.charCodeAt(0);
  if (c < 256) return c;
  return CP1252[c];
}

let repairedStrings = 0;
function fixText(s) {
  if (!/[\u00C2-\u00F4]/.test(s)) return s;
  const out = s.replace(RUN, (run) => {
    const bytes = [];
    for (const ch of run) {
      const b = toByte(ch);
      if (b === undefined) return run;
      bytes.push(b);
    }
    try {
      const text = decoder.decode(Uint8Array.from(bytes));
      return text.includes('\uFFFD') ? run : text;
    } catch {
      return run;
    }
  });
  if (out !== s) repairedStrings += 1;
  return out;
}

function walk(value, key) {
  if (typeof value === 'string') return key === 'id' || key === 'sourceHash' ? value : fixText(value);
  if (Array.isArray(value)) return value.map((item) => walk(item));
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) value[k] = walk(value[k], k);
  }
  return value;
}

for (const video of videos) walk(video);

// ---- 2. country naming ---------------------------------------------------
let countryNormalized = 0;
for (const video of videos) {
  if (video.country === 'Turkey') {
    video.country = 'Türkiye';
    countryNormalized += 1;
  }
}

// ---- 3. fill missing city from the title -----------------------------------
const AMBIGUOUS = new Set(['Nice', 'Split', 'Fira', 'Washington', 'Santiago', 'Neuss', 'Hilden', 'Ratingen', 'Bali']);
const cityCountries = new Map();
for (const v of videos) {
  if (!v.city || !v.country) continue;
  const m = cityCountries.get(v.city) || new Map();
  m.set(v.country, (m.get(v.country) || 0) + 1);
  cityCountries.set(v.city, m);
}
const knownCities = [...cityCountries.entries()]
  .filter(([name]) => !AMBIGUOUS.has(name))
  .map(([name, m]) => ({
    name,
    country: [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matchers = knownCities.map((c) => ({
  ...c,
  re: new RegExp('(^|[^\\p{L}])' + escapeRe(c.name) + '($|[^\\p{L}])', 'u')
}));

let citiesFilled = 0;
const filledByCity = {};
for (const v of videos) {
  if (v.city) continue;
  if (String(v.category || '').toLowerCase() === 'documentaries') continue;
  const title = String(v.title || '');
  const hits = matchers.filter((m) => m.re.test(title));
  if (hits.length !== 1) continue;
  const hit = hits[0];
  if (v.country && v.country !== hit.country) continue;
  v.city = hit.name;
  if (!v.country) v.country = hit.country;
  citiesFilled += 1;
  filledByCity[hit.name] = (filledByCity[hit.name] || 0) + 1;
}

console.log({ videos: videos.length, repairedStrings, countryNormalized, citiesFilled });
console.log(Object.entries(filledByCity).sort((a, b) => b[1] - a[1]).slice(0, 15));

if (WRITE) {
  fs.writeFileSync(FILE, JSON.stringify(videos, null, indent || undefined) + (raw.endsWith('\n') ? '\n' : ''));
  console.log('written');
}
