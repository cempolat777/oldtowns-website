// Fills missing country/city in src/data/videos.json from "City, Country" patterns in titles.
// New cities are only created when at least MIN_VIDEOS videos agree (avoids thin city pages).
//   node scripts/infer-locations.mjs            (dry run)
//   node scripts/infer-locations.mjs --write
import fs from 'node:fs';

const FILE = new URL('../src/data/videos.json', import.meta.url);
const WRITE = process.argv.includes('--write');
const MIN_VIDEOS = 3;
const raw = fs.readFileSync(FILE, 'utf8');
const indent = raw.startsWith('[\n  ') ? 2 : 0;
const videos = JSON.parse(raw);

const knownCountries = [...new Set(videos.map((v) => v.country).filter(Boolean))];
const ALIASES = {
  England: 'United Kingdom', Scotland: 'United Kingdom', Wales: 'United Kingdom',
  'Northern Ireland': 'United Kingdom', UK: 'United Kingdom', USA: 'United States',
  'United States of America': 'United States', Turkey: 'Türkiye', Turkiye: 'Türkiye',
  UAE: 'United Arab Emirates', 'Czech Republic': 'Czechia', Korea: 'South Korea'
};
const names = new Map(knownCountries.map((c) => [c, c]));
for (const [a, c] of Object.entries(ALIASES)) if (knownCountries.includes(c)) names.set(a, c);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const countryAlt = [...names.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
const COUNTRY_RE = new RegExp('(^|[^\\p{L}])(' + countryAlt + ')(?![\\p{L}])', 'gu');
const CITY_COMMA_RE = new RegExp(
  "(?:^|[|\\-–—:•/\\s])((?:[\\p{Lu}][\\p{L}'’.-]+)(?:\\s(?:[\\p{Lu}][\\p{L}'’.-]+|de|del|la|le|di|da|am|an|of|upon)){0,3}),\\s*(" + countryAlt + ')(?![\\p{L}])',
  'gu'
);
const STOP = new Set(['Walking','Walk','Tour','Tours','Night','Rain','Rainy','Evening','Morning','Winter','Summer','Spring','Autumn','Christmas','Beautiful','Relaxing','Virtual','City','Town','Village','Airport','Beach','Old','New','Best','Most','Hidden','Part','Day','Full','Complete','Sunset','Sunrise','Snow','Snowy','Live','Aerial','Drone','Travel','Explore','Exploring','Trip','Weekend','Cinematic','Scenic']);

// ---- country from title when missing
let countryFilled = 0;
for (const v of videos) {
  if (v.country) continue;
  const found = new Set();
  for (const m of String(v.title || '').matchAll(COUNTRY_RE)) found.add(names.get(m[2]));
  if (found.size === 1) { v.country = [...found][0]; countryFilled += 1; }
}

// ---- city candidates
const cand = new Map();
for (const v of videos) {
  if (v.city || String(v.category).toLowerCase() === 'documentaries') continue;
  const title = String(v.title || '');
  const hits = [...title.matchAll(CITY_COMMA_RE)];
  if (hits.length !== 1) continue;
  let city = hits[0][1].trim();
  if (city === city.toUpperCase()) city = city.toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
  if (city === 'Amalfi Coast') city = 'Amalfi';
  const country = names.get(hits[0][2]);
  if (city.split(/\s+/).some((w) => STOP.has(w))) continue;
  if (names.has(city)) continue;
  if (v.country && v.country !== country) continue;
  const key = city + '|' + country;
  const e = cand.get(key) || { city, country, ids: [] };
  e.ids.push(v.id);
  cand.set(key, e);
}

const accepted = [...cand.values()].filter((e) => e.ids.length >= MIN_VIDEOS).sort((a, b) => b.ids.length - a.ids.length);
console.log({ countryFilled, candidates: cand.size, acceptedCities: accepted.length, videos: accepted.reduce((n, e) => n + e.ids.length, 0) });
console.log(accepted.map((e) => `${e.city} (${e.country}) x${e.ids.length}`).join('\n'));

if (WRITE) {
  const byId = new Map(videos.map((v) => [v.id, v]));
  for (const e of accepted) for (const id of e.ids) { const v = byId.get(id); v.city = e.city; v.country = e.country; }
  fs.writeFileSync(FILE, JSON.stringify(videos, null, indent || undefined) + (raw.endsWith('\n') ? '\n' : ''));
  console.log('written');
}
