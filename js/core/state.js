// Stato di Tavolo Arcano: un unico oggetto versionato.
// Profili multipli: più campagne (gruppo, combattimento, bottino XP) e
// più personaggi (con grimorio opzionale). La migrazione importa sia
// DM Assistant (chiave dm_assistant_v2 e legacy dm_*) sia Grimorio
// (grimorio_v2 e legacy character/grimorio_theme).

import {
  ABILITIES, CLASSES, clamp, maxHp, resourceDefinitions, slotMaximums,
} from './rules.js';

export const STORAGE_KEY = 'tavolo_arcano_v1';
export const THEMES = ['steampunk', 'bosco', 'drago', 'ghiaccio', 'pergamena'];
export const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.45];

let idCounter = 0;
export function newId(prefix = 'id') {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const toInt = (value, fallback) => {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
};
const stringList = (raw) => (Array.isArray(raw)
  ? [...new Set(raw.filter((x) => typeof x === 'string'))] : []);
function levelMap(raw) {
  const map = {};
  for (let level = 1; level <= 9; level += 1) {
    map[level] = Math.max(0, toInt(raw?.[level], 0));
  }
  return map;
}

const LEGACY_STAT_KEYS = { for: 'str', des: 'dex', cos: 'con', sag: 'wis' };
function sanitizeStats(raw) {
  const stats = {};
  for (const ability of ABILITIES) {
    const legacyKey = Object.keys(LEGACY_STAT_KEYS)
      .find((key) => LEGACY_STAT_KEYS[key] === ability);
    stats[ability] = clamp(toInt(raw?.[ability] ?? raw?.[legacyKey], 10), 1, 30);
  }
  return stats;
}

export function defaultCharacter(overrides = {}) {
  return sanitizeCharacter({
    id: newId('pg'),
    name: 'Mago Novizio', class: 'Mago', level: 1,
    stats: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
    hpBase: 6, baseAc: 10,
    preparedSpells: ['5e_luce', '5e_scudo', '5e_individuazione_del_magico'],
    ...overrides,
  });
}

export function sanitizeCharacter(raw) {
  if (!raw || typeof raw !== 'object') return defaultCharacter();
  const overrides = {};
  if (raw.spellAbilityOverrides && typeof raw.spellAbilityOverrides === 'object') {
    for (const [spellId, value] of Object.entries(raw.spellAbilityOverrides)) {
      let ability = typeof value === 'string' ? value : value?.ability;
      ability = LEGACY_STAT_KEYS[ability] ?? ability;
      if (ABILITIES.includes(ability)) overrides[spellId] = ability;
    }
  }
  const character = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('pg'),
    name: String(raw.name ?? 'Senza nome').trim() || 'Senza nome',
    class: CLASSES[raw.class] ? raw.class : 'Mago',
    race: String(raw.race ?? ''),
    alignment: String(raw.alignment ?? ''),
    level: clamp(toInt(raw.level, 1), 1, 20),
    stats: sanitizeStats(raw.stats),
    hpBase: Math.max(1, toInt(raw.hpBase ?? raw.hpMax, 8)),
    baseAc: clamp(toInt(raw.baseAc, 10), 0, 40),
    currentHp: 0,
    xp: Math.max(0, toInt(raw.xp, 0)),
    preparedSpells: stringList(raw.preparedSpells),
    favoriteSpells: stringList(raw.favoriteSpells),
    spellAbilityOverrides: overrides,
    slotsUsed: levelMap(raw.slotsUsed),
    customSlotBonus: levelMap(raw.customSlotBonus),
    manualSlotMode: raw.manualSlotMode === true,
    manualSlots: levelMap(raw.manualSlots),
    bonusCantrips: Math.max(0, toInt(raw.bonusCantrips, 0)),
    resources: {},
    lists: {},
    notes: String(raw.notes ?? ''),
  };
  character.currentHp = clamp(
    toInt(raw.currentHp, maxHp(character)), 0, maxHp(character));
  const maximums = slotMaximums(character);
  for (let level = 1; level <= 9; level += 1) {
    character.slotsUsed[level] = clamp(character.slotsUsed[level], 0, maximums[level]);
  }
  for (const def of resourceDefinitions(character)) {
    const saved = Number(raw.resources?.[def.key]);
    character.resources[def.key] = Number.isFinite(saved)
      ? clamp(Math.trunc(saved), 0, def.max) : def.max;
  }
  if (raw.lists && typeof raw.lists === 'object') {
    for (const [key, value] of Object.entries(raw.lists)) {
      character.lists[key] = stringList(value);
    }
  }
  return character;
}

export function sanitizeCombatant(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const max = Math.max(1, toInt(raw.maxHp, 10));
  const spellcasting = raw.spellcasting && typeof raw.spellcasting === 'object'
    ? {
      dc: toInt(raw.spellcasting.dc, 10),
      attack: toInt(raw.spellcasting.attack, 0),
      slotsMax: levelMap(raw.spellcasting.slotsMax),
      slotsUsed: levelMap(raw.spellcasting.slotsUsed),
      spells: Array.isArray(raw.spellcasting.spells)
        ? raw.spellcasting.spells.filter((s) => s && typeof s.name === 'string')
          .map((s) => ({
            name: s.name, level: clamp(toInt(s.level, 0), 0, 9),
            spellId: typeof s.spellId === 'string' ? s.spellId : null,
          })) : [],
    } : null;
  if (spellcasting) {
    for (let level = 1; level <= 9; level += 1) {
      spellcasting.slotsUsed[level] = clamp(
        spellcasting.slotsUsed[level], 0, spellcasting.slotsMax[level]);
    }
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('comb'),
    kind: ['pg', 'monster', 'npc'].includes(raw.kind) ? raw.kind : 'monster',
    refId: typeof raw.refId === 'string' ? raw.refId : null,
    name: String(raw.name ?? 'Creatura').trim() || 'Creatura',
    initiative: toInt(raw.initiative, 0),
    dex: clamp(toInt(raw.dex, 10), 1, 30),
    ac: clamp(toInt(raw.ac, 10), 0, 40),
    maxHp: max,
    currentHp: clamp(toInt(raw.currentHp, max), 0, max),
    xp: Math.max(0, toInt(raw.xp, 0)),
    cr: raw.cr ?? null,
    conditions: Array.isArray(raw.conditions)
      ? raw.conditions.filter((c) => c && typeof c.name === 'string')
        .map((c) => ({
          name: c.name,
          roundsLeft: c.roundsLeft == null ? null : Math.max(0, toInt(c.roundsLeft, 0)),
        })) : [],
    effects: Array.isArray(raw.effects)
      ? raw.effects.filter((e) => e && typeof e.name === 'string')
        .map((e) => ({
          name: e.name,
          spellId: typeof e.spellId === 'string' ? e.spellId : null,
          roundsLeft: e.roundsLeft == null ? null : Math.max(0, toInt(e.roundsLeft, 0)),
          concentration: e.concentration === true,
        })) : [],
    spellcasting,
  };
}

export function defaultCampaign(overrides = {}) {
  return sanitizeCampaign({
    id: newId('camp'), name: 'La mia campagna', partyIds: [],
    combatants: [], round: 1, turnIndex: 0, xpPool: 0, log: [],
    encounter: {}, savedEncounters: [],
    ...overrides,
  });
}

function sanitizeEncounter(raw) {
  const encounter = {};
  if (raw && typeof raw === 'object') {
    for (const [monsterId, qty] of Object.entries(raw)) {
      const count = clamp(toInt(qty, 0), 0, 50);
      if (count > 0) encounter[monsterId] = count;
    }
  }
  return encounter;
}

export function sanitizeCampaign(raw) {
  if (!raw || typeof raw !== 'object') return defaultCampaign();
  const combatants = (Array.isArray(raw.combatants) ? raw.combatants : [])
    .map(sanitizeCombatant).filter(Boolean);
  const savedEncounters = (Array.isArray(raw.savedEncounters) ? raw.savedEncounters : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({
      id: typeof e.id === 'string' && e.id ? e.id : newId('enc'),
      name: String(e.name ?? '').trim() || 'Incontro',
      date: /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : '',
      monsters: sanitizeEncounter(e.monsters),
    }))
    .filter((e) => Object.keys(e.monsters).length)
    .slice(0, 100);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('camp'),
    name: String(raw.name ?? 'Campagna').trim() || 'Campagna',
    partyIds: stringList(raw.partyIds),
    combatants,
    round: Math.max(1, toInt(raw.round, 1)),
    turnIndex: combatants.length
      ? clamp(toInt(raw.turnIndex, 0), 0, combatants.length - 1) : 0,
    xpPool: Math.max(0, toInt(raw.xpPool, 0)),
    log: stringList(raw.log).slice(0, 50),
    encounter: sanitizeEncounter(raw.encounter),
    savedEncounters,
  };
}

export function defaultState() {
  const character = defaultCharacter();
  const campaign = defaultCampaign({ partyIds: [character.id] });
  return {
    version: 1,
    theme: 'steampunk',
    textScale: 1,
    keepAwake: true,
    mode: 'master',
    characters: [character],
    campaigns: [campaign],
    activeCharacterId: character.id,
    activeCampaignId: campaign.id,
    concentration: {},
  };
}

export function sanitizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object') return state;
  state.theme = THEMES.includes(raw.theme) ? raw.theme : 'steampunk';
  state.mode = raw.mode === 'character' ? 'character' : 'master';
  state.textScale = TEXT_SCALES.includes(raw.textScale) ? raw.textScale : 1;
  state.keepAwake = raw.keepAwake !== false;
  const characters = (Array.isArray(raw.characters) ? raw.characters : [])
    .map(sanitizeCharacter);
  if (characters.length) state.characters = characters;
  const campaigns = (Array.isArray(raw.campaigns) ? raw.campaigns : [])
    .map(sanitizeCampaign);
  if (campaigns.length) state.campaigns = campaigns;
  state.activeCharacterId = state.characters
    .some((c) => c.id === raw.activeCharacterId)
    ? raw.activeCharacterId : state.characters[0].id;
  state.activeCampaignId = state.campaigns
    .some((c) => c.id === raw.activeCampaignId)
    ? raw.activeCampaignId : state.campaigns[0].id;
  state.concentration = raw.concentration && typeof raw.concentration === 'object'
    ? Object.fromEntries(Object.entries(raw.concentration)
      .filter(([, v]) => typeof v === 'string')) : {};
  return state;
}

/* ---------------- Migrazioni ---------------- */

function migrateDmAssistant(raw, state) {
  if (!raw || typeof raw !== 'object') return false;
  const party = (Array.isArray(raw.party) ? raw.party : []).map(sanitizeCharacter);
  if (party.length) {
    state.characters = party;
    state.activeCharacterId = party[0].id;
  }
  const campaign = defaultCampaign({
    name: 'La mia campagna',
    partyIds: party.map((c) => c.id),
    combatants: raw.combatants ?? [],
    round: raw.round ?? 1,
    turnIndex: raw.turnIndex ?? 0,
    xpPool: raw.xpPool ?? 0,
    log: raw.log ?? [],
  });
  state.campaigns = [campaign];
  state.activeCampaignId = campaign.id;
  return true;
}

function migrateGrimorio(raw, state) {
  const characterRaw = raw?.character ?? raw;
  if (!characterRaw || typeof characterRaw !== 'object' || !characterRaw.name) return false;
  // Risorse/liste nel formato vecchio {max,current} e array.
  const resources = {};
  const lists = { ...(characterRaw.lists ?? {}) };
  if (characterRaw.resources && typeof characterRaw.resources === 'object') {
    for (const [key, value] of Object.entries(characterRaw.resources)) {
      if (Array.isArray(value)) lists[key] = value;
      else if (value && typeof value === 'object') {
        if (Number.isFinite(Number(value.current))) resources[key] = Number(value.current);
        if (Array.isArray(value.known)) lists[`${key}Known`] = value.known;
      } else if (Number.isFinite(Number(value))) resources[key] = Number(value);
    }
  }
  const slotsUsed = characterRaw.slotsUsed ?? Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [i + 1, characterRaw.slots?.[i + 1]?.used ?? 0]));
  const character = sanitizeCharacter({
    ...characterRaw, resources, lists, slotsUsed,
  });
  const existing = state.characters.findIndex((c) => c.name === character.name);
  if (existing >= 0) {
    character.id = state.characters[existing].id;
    state.characters[existing] = character;
  } else {
    state.characters.push(character);
  }
  state.activeCharacterId = character.id;
  if (THEMES.includes(raw?.theme)) state.theme = raw.theme;
  if (typeof raw?.concentration === 'string') {
    state.concentration[character.id] = raw.concentration;
  }
  return true;
}

/** Applica un personaggio Grimorio proveniente dall'altra origine. */
export function applyGrimorioImport(state, raw) {
  const migrated = migrateGrimorio(raw, state);
  return migrated ? sanitizeState(state) : state;
}

function readJson(storage, key) {
  try {
    const text = storage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
}

export function loadState(storage) {
  const store = safeStorage(storage);
  const saved = readJson(store, STORAGE_KEY);
  if (saved) return sanitizeState(saved);

  const state = defaultState();
  let migrated = false;
  const dm = readJson(store, 'dm_assistant_v2');
  if (dm) migrated = migrateDmAssistant(dm, state) || migrated;
  else {
    const legacyParty = readJson(store, 'dm_party');
    if (Array.isArray(legacyParty) && legacyParty.length) {
      migrated = migrateDmAssistant({
        party: legacyParty,
        xpPool: Number(store.getItem('dm_total_xp')) || 0,
        log: readJson(store, 'dm_log') ?? [],
      }, state) || migrated;
    }
  }
  const grimorio = readJson(store, 'grimorio_v2');
  if (grimorio) migrated = migrateGrimorio(grimorio, state) || migrated;
  else {
    const legacyCharacter = readJson(store, 'character');
    if (legacyCharacter) {
      migrated = migrateGrimorio(
        { character: legacyCharacter, theme: store.getItem('grimorio_theme') },
        state) || migrated;
    }
  }
  return sanitizeState(state);
}

export function saveState(state, storage) {
  try {
    safeStorage(storage).setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportState(state) {
  return JSON.stringify({
    ...state, _app: 'tavolo-arcano', _exportDate: new Date().toISOString(),
  }, null, 2);
}

export function importState(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data || typeof data !== 'object') throw new Error('File non valido');
  if (Array.isArray(data.characters) && Array.isArray(data.campaigns)) {
    return sanitizeState(data);
  }
  // Backup delle app precedenti.
  const state = defaultState();
  if (data.party || data.combatants) migrateDmAssistant(data, state);
  else if (data.character || data.name) migrateGrimorio(data, state);
  else throw new Error('Formato non riconosciuto');
  return sanitizeState(state);
}
