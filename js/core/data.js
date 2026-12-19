// Caricamento dei database JSON (mostri e incantesimi).
// Niente cache-busting con timestamp: gli URL stabili permettono al
// service worker di servire i dati dalla cache, anche offline.

import { normalizeText, parseCr } from './rules.js';

export const MONSTER_FILES = [
  'data/monsters/v35_low_cr.json',
  'data/monsters/v35_high_cr.json',
  'data/monsters/v5_low_cr.json',
  'data/monsters/v5_high_cr.json',
];

export const SPELL_FILES = [
  'data/spells/v35_lvl0.json',
  'data/spells/v35_lvl1.json',
  'data/spells/v35_lvl2.json',
  'data/spells/v35_lvl3plus.json',
  'data/spells/v5_lvl0.json',
  'data/spells/v5_lvl1.json',
  'data/spells/v5_lvl2.json',
  'data/spells/v5_lvl3plus.json',
];

export const ALL_DATA_FILES = [...MONSTER_FILES, ...SPELL_FILES];

async function loadFile(url, fetchFn) {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error(`${url}: atteso un array JSON`);
  return data.filter((item) => item && typeof item.name === 'string' && item.id);
}

/**
 * Carica tutti i file in parallelo. Un file mancante non blocca gli altri:
 * viene riportato in `failures` così l'interfaccia può avvisare l'utente
 * invece di mostrare una ricerca vuota senza spiegazioni.
 */
export async function loadDatabase(fetchFn = fetch) {
  const load = async (files) => {
    const settled = await Promise.allSettled(files.map((f) => loadFile(f, fetchFn)));
    const items = [];
    const failures = [];
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') items.push(...result.value);
      else failures.push(files[index]);
    });
    return { items, failures };
  };

  const [monsters, spells] = await Promise.all([
    load(MONSTER_FILES),
    load(SPELL_FILES),
  ]);

  monsters.items.sort((a, b) =>
    (parseCr(a.cr) ?? 0) - (parseCr(b.cr) ?? 0) || a.name.localeCompare(b.name));
  spells.items.sort((a, b) =>
    (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name));

  return {
    monsters: monsters.items,
    spells: spells.items,
    failures: [...monsters.failures, ...spells.failures],
  };
}

function monsterHaystack(monster) {
  return normalizeText([
    monster.name, monster.type, monster.subtype, monster.environment?.join(' '),
  ].join(' '));
}

function spellHaystack(spell) {
  return normalizeText([
    spell.name, spell.school, spell.classes?.join(' '), spell.short_desc,
  ].join(' '));
}

// I nomi dei mostri sono in inglese, gli incantesimi in italiano:
// questi sinonimi permettono di cercare "orco" o "drago" e trovare
// comunque Orc Warrior e i draghi.
const SYNONYMS = {
  orco: 'orc', scheletro: 'skeleton', drago: 'dragon', vampiro: 'vampire',
  mummia: 'mummy', gigante: 'giant', ragno: 'spider', ratto: 'rat',
  topo: 'rat', lupo: 'worg', orso: 'owlbear', gufo: 'owlbear',
  cavaliere: 'knight', morte: 'death', guerriero: 'warrior',
  esploratore: 'scout', capitano: 'captain', ombra: 'shadow',
  spettro: 'spectre', arpia: 'harpy', basilisco: 'basilisk',
  minotauro: 'minotaur', segugio: 'hound', infernale: 'hell',
  ferro: 'iron', pietra: 'stone', gelo: 'frost', tempesta: 'storm',
  antico: 'ancient', giovane: 'young', rosso: 'red', nero: 'black',
  signore: 'lord', belva: 'beast',
};

/** Filtra per edizione, tipo e testo libero (nome, tipo, scuola, classi). */
export function searchDatabase(database, { edition, type, query }) {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  const matches = (item, haystack) => {
    if (item.edition !== edition) return false;
    if (!tokens.length) return true;
    const text = haystack(item);
    return tokens.every((token) =>
      text.includes(token) || (SYNONYMS[token] && text.includes(SYNONYMS[token])));
  };
  return {
    monsters: type === 'spell' ? []
      : database.monsters.filter((m) => matches(m, monsterHaystack)),
    spells: type === 'monster' ? []
      : database.spells.filter((s) => matches(s, spellHaystack)),
  };
}
