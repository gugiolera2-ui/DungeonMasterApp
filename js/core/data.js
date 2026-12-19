// Database di Tavolo Arcano: 385 incantesimi 5e (da Grimorio) e
// bestiario SRD 5.1 completo più le varianti custom esistenti.
// URL stabili senza cache-busting: il service worker serve offline.

import { CLASS_DATA_KEY, normalizeText } from './rules.js';

export const MONSTER_FILES = [
  'data/monsters/v5_low_cr.json',
  'data/monsters/v5_high_cr.json',
];
export const SPELL_FILES = [
  'data/spells/v5_lvl0.json',
  'data/spells/v5_lvl1.json',
  'data/spells/v5_lvl2.json',
  'data/spells/v5_lvl3plus.json',
];
export const ALL_DATA_FILES = [...MONSTER_FILES, ...SPELL_FILES];

export const SCHOOL_ICONS = {
  Ammaliamento: '💫', Divinazione: '🔮', Evocazione: '🔆', Illusione: '🌀',
  Invocazione: '📿', Negromanzia: '💀', Trasmutazione: '⚗️', Abiurazione: '🛡️',
};

// Sinonimi italiani per cercare i mostri col nome inglese.
const MONSTER_SYNONYMS = {
  orco: 'orc', drago: 'dragon', scheletro: 'skeleton', zombie: 'zombie',
  goblin: 'goblin', ragno: 'spider', lupo: 'wolf', orso: 'bear',
  gigante: 'giant', demone: 'demon', diavolo: 'devil', vampiro: 'vampire',
  mummia: 'mummy', fantasma: 'ghost', strega: 'hag', serpente: 'snake',
  topo: 'rat', pipistrello: 'bat', cavallo: 'horse', leone: 'lion',
  tigre: 'tiger', aquila: 'eagle', gufo: 'owl', corvo: 'raven',
  melma: 'ooze', golem: 'golem', elementale: 'elemental', fatato: 'fey',
  nonmorto: 'undead', guerriero: 'warrior', mago: 'mage', sacerdote: 'priest',
  assassino: 'assassin', bandito: 'bandit', guardia: 'guard', cavaliere: 'knight',
  troll: 'troll', ogre: 'ogre', minotauro: 'minotaur', idra: 'hydra',
  chimera: 'chimera', manticora: 'manticore', grifone: 'griffon',
  unicorno: 'unicorn', pegaso: 'pegasus', kraken: 'kraken', lich: 'lich',
};

async function loadFile(url, fetchFn) {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error(`${url}: atteso un array JSON`);
  return data;
}

export async function loadDatabase(fetchFn = fetch) {
  const files = [
    ...MONSTER_FILES.map((url) => ({ url, kind: 'monsters' })),
    ...SPELL_FILES.map((url) => ({ url, kind: 'spells' })),
  ];
  const settled = await Promise.allSettled(
    files.map((file) => loadFile(file.url, fetchFn)));
  const monsters = [];
  const spells = [];
  const failures = [];
  settled.forEach((result, index) => {
    if (result.status !== 'fulfilled') {
      failures.push(files[index].url);
      return;
    }
    if (files[index].kind === 'monsters') monsters.push(...result.value);
    else spells.push(...result.value);
  });
  monsters.sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name));
  spells.sort((a, b) => a.livello - b.livello || a.nome.localeCompare(b.nome, 'it'));
  return { monsters, spells, failures };
}

function tokens(query) {
  return normalizeText(query).split(/\s+/).filter(Boolean)
    .map((token) => MONSTER_SYNONYMS[token] ?? token);
}

export function searchMonsters(monsters, { query = '', type = 'all', maxCr = null } = {}) {
  const terms = tokens(query);
  return monsters.filter((monster) => {
    if (type !== 'all' && monster.type !== type) return false;
    if (maxCr !== null && monster.cr > maxCr) return false;
    if (!terms.length) return true;
    const haystack = normalizeText([
      monster.name, monster.type, monster.subtype, monster.alignment,
      (monster.environment ?? []).join(' '),
    ].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}

export function searchSpells(spells, filters, character) {
  const terms = normalizeText(filters.query).split(/\s+/).filter(Boolean);
  const classKey = filters.className === 'all'
    ? null : CLASS_DATA_KEY[filters.className] ?? filters.className.toLowerCase();
  return spells.filter((spell) => {
    if (filters.levels.length && !filters.levels.includes(spell.livello)) return false;
    if (classKey && !spell.lanciatori.includes(classKey)) return false;
    if (filters.school !== 'all' && spell.scuola !== filters.school) return false;
    if (filters.onlyPrepared && !character.preparedSpells.includes(spell.id)) return false;
    if (filters.onlyFavorites && !character.favoriteSpells.includes(spell.id)) return false;
    if (filters.onlyRitual && !spell.rituale) return false;
    if (filters.onlyConcentration && !spell.concentrazione) return false;
    if (terms.length) {
      const haystack = normalizeText([
        spell.nome, spell.scuola, spell.lanciatori.join(' '), spell.descrizione,
      ].join(' '));
      if (!terms.every((term) => haystack.includes(term))) return false;
    }
    return true;
  });
}
