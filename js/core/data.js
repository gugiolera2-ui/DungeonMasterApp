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
export const REFERENCE_FILES = [
  'data/reference/magic_items.json',
  'data/reference/conditions.json',
];
export const ALL_DATA_FILES = [...MONSTER_FILES, ...SPELL_FILES, ...REFERENCE_FILES];

export const SCHOOL_ICONS = {
  Ammaliamento: '💫', Divinazione: '🔮', Evocazione: '🔆', Illusione: '🌀',
  Invocazione: '📿', Necromanzia: '💀', Trasmutazione: '⚗️', Abiurazione: '🛡️',
};

// Sinonimi e varianti per la ricerca dei mostri.
const MONSTER_SYNONYMS = {
  nonmorto: 'non morto', nonmorti: 'non morto', licantropo: 'mannaro',
  dragon: 'drago', orc: 'orco', skeleton: 'scheletro', wolf: 'lupo',
  bear: 'orso', giant: 'gigante', vampire: 'vampiro', ghost: 'fantasma',
  spider: 'ragno', snake: 'serpente', rat: 'ratto', horse: 'cavallo',
  wizard: 'mago', mage: 'mago', priest: 'sacerdote', knight: 'cavaliere',
  guard: 'guardia', bandit: 'bandito', assassin: 'assassino',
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
    { url: REFERENCE_FILES[0], kind: 'items' },
    { url: REFERENCE_FILES[1], kind: 'conditions' },
  ];
  const settled = await Promise.allSettled(
    files.map((file) => loadFile(file.url, fetchFn)));
  const monsters = [];
  const spells = [];
  const items = [];
  const conditions = [];
  const failures = [];
  settled.forEach((result, index) => {
    if (result.status !== 'fulfilled') {
      failures.push(files[index].url);
      return;
    }
    if (files[index].kind === 'monsters') monsters.push(...result.value);
    else if (files[index].kind === 'spells') spells.push(...result.value);
    else if (files[index].kind === 'items') items.push(...result.value);
    else conditions.push(...result.value);
  });
  monsters.sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name));
  spells.sort((a, b) => a.livello - b.livello || a.nome.localeCompare(b.nome, 'it'));
  items.sort((a, b) => a.name.localeCompare(b.name, 'it'));
  conditions.sort((a, b) => a.name.localeCompare(b.name, 'it'));
  return { monsters, spells, items, conditions, failures };
}

// Ricerca fuzzy leggera (stile Fuse.js, senza dipendenze): un termine
// corrisponde se è contenuto, è una sottosequenza, o dista poche lettere
// da una parola del testo (refusi). Punteggio più alto = migliore.
function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = next;
    }
  }
  return row[b.length];
}

function isSubsequence(term, word) {
  let i = 0;
  for (const ch of word) if (ch === term[i]) i += 1;
  return i === term.length;
}

export function fuzzyScore(term, haystack) {
  if (!term) return 1;
  if (haystack.includes(term)) return 100 - haystack.indexOf(term);
  let best = 0;
  for (const word of haystack.split(/[^a-z0-9]+/).filter(Boolean)) {
    if (word.startsWith(term)) best = Math.max(best, 80);
    else if (term.length >= 3 && isSubsequence(term, word)) {
      best = Math.max(best, 50);
    } else if (term.length >= 4) {
      const distance = levenshtein(term, word);
      const allowed = term.length >= 5 ? 2 : 1;
      if (distance <= allowed) best = Math.max(best, 60 - distance * 10);
    }
  }
  return best;
}

function tokens(query) {
  return normalizeText(query).split(/\s+/).filter(Boolean)
    .map((token) => MONSTER_SYNONYMS[token] ?? token);
}

export function searchMonsters(monsters, { query = '', type = 'all', maxCr = null } = {}) {
  const terms = tokens(query);
  const scored = [];
  for (const monster of monsters) {
    if (type !== 'all' && monster.type !== type) continue;
    if (maxCr !== null && monster.cr > maxCr) continue;
    if (!terms.length) { scored.push([0, monster]); continue; }
    const haystack = normalizeText([
      monster.name, monster.name_en, monster.type, monster.subtype, monster.alignment,
      (monster.environment ?? []).join(' '),
    ].join(' '));
    const scores = terms.map((term) => fuzzyScore(term, haystack));
    if (scores.every((score) => score > 0)) {
      scored.push([scores.reduce((a, b) => a + b, 0), monster]);
    }
  }
  if (terms.length) scored.sort((a, b) => b[0] - a[0]);
  return scored.map(([, monster]) => monster);
}

export function searchSpells(spells, filters, character) {
  const terms = normalizeText(filters.query).split(/\s+/).filter(Boolean);
  const classKey = filters.className === 'all'
    ? null : CLASS_DATA_KEY[filters.className] ?? filters.className.toLowerCase();
  const scored = [];
  for (const spell of spells) {
    if (filters.levels.length && !filters.levels.includes(spell.livello)) continue;
    if (classKey && !spell.lanciatori.includes(classKey)) continue;
    if (filters.school !== 'all' && spell.scuola !== filters.school) continue;
    if (filters.onlyPrepared && !character.preparedSpells.includes(spell.id)) continue;
    if (filters.onlyFavorites && !character.favoriteSpells.includes(spell.id)) continue;
    if (filters.onlyRitual && !spell.rituale) continue;
    if (filters.onlyConcentration && !spell.concentrazione) continue;
    if (!terms.length) { scored.push([0, spell]); continue; }
    // Fuzzy su nome/scuola/classi; nella descrizione solo corrispondenza esatta.
    const title = normalizeText(
      [spell.nome, spell.scuola, spell.lanciatori.join(' ')].join(' '));
    const description = normalizeText(spell.descrizione);
    const scores = terms.map((term) => Math.max(
      fuzzyScore(term, title), description.includes(term) ? 40 : 0));
    if (scores.every((score) => score > 0)) {
      scored.push([scores.reduce((a, b) => a + b, 0), spell]);
    }
  }
  if (terms.length) scored.sort((a, b) => b[0] - a[0]);
  return scored.map(([, spell]) => spell);
}

/** Ricerca fuzzy su oggetti magici e condizioni di riferimento. */
export function searchReference(records, query = '') {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return records;
  const scored = [];
  for (const record of records) {
    const title = normalizeText(
      [record.name, record.name_en, record.category, record.rarity].join(' '));
    const description = normalizeText(record.desc);
    const scores = terms.map((term) => Math.max(
      fuzzyScore(term, title), description.includes(term) ? 40 : 0));
    if (scores.every((score) => score > 0)) {
      scored.push([scores.reduce((a, b) => a + b, 0), record]);
    }
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.map(([, record]) => record);
}

/**
 * Spezza una descrizione lunga in blocchi renderizzabili: paragrafi,
 * elenchi puntati (righe "- ...") e tabelle markdown (righe "| a | b |",
 * con riga separatrice "|---|---|"). Le descrizioni SRD di oggetti magici
 * e condizioni contengono tabelle ed elenchi: senza questo passaggio
 * verrebbero mostrati grezzi, con le barre verticali.
 */
export function parseRichBlocks(text) {
  const blocks = [];
  let paragraph = [];
  let list = null;
  let table = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'p', text: paragraph.join('\n') });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: 'ul', items: list });
    list = null;
  };
  const flushTable = () => {
    if (table && table.rows.length) {
      blocks.push({ type: 'table', head: table.head, rows: table.rows });
    }
    table = null;
  };
  const flushAll = () => { flushParagraph(); flushList(); flushTable(); };
  // (le righe vuote non chiudono tabelle ed elenchi: nei dati SRD
  // separano anche le righe di una stessa tabella)
  for (const rawLine of String(text ?? '').split('\n')) {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); continue; }
    if (line.startsWith('|')) {
      flushParagraph(); flushList();
      const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // separatrice
      if (!table) table = { head: cells, rows: [] };
      else table.rows.push(cells);
      continue;
    }
    flushTable();
    if (line.startsWith('- ')) {
      flushParagraph();
      (list ??= []).push(line.slice(2));
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}
