// Stato dell'app: un unico oggetto versionato, salvato in localStorage.
// La migrazione importa i dati della vecchia versione (chiavi dm_*) senza
// perdere party, XP o diario. Ogni lettura è difensiva: dati corrotti o
// di versioni vecchie non devono mai impedire l'avvio.

import { ABILITIES, clamp, maxHp } from './rules.js';

export const STORAGE_KEY = 'dm_assistant_v2';
const LEGACY_KEYS = {
  party: 'dm_party',
  activePgs: 'dm_active_pgs',
  totalXp: 'dm_total_xp',
  log: 'dm_log',
};
const MAX_LOG_ENTRIES = 50;

let idCounter = 0;
export function newId(prefix = 'id') {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultState() {
  return {
    version: 2,
    edition: '3.5',
    party: [],
    combatants: [],
    round: 1,
    turnIndex: 0,
    xpPool: 0,
    log: [],
  };
}

function toInt(value, fallback) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

export function sanitizePg(raw, activeIds = new Set()) {
  if (!raw || typeof raw !== 'object') return null;
  const stats = {};
  for (const ability of ABILITIES) {
    stats[ability] = clamp(toInt(raw.stats?.[ability], 10), 1, 30);
  }
  const pg = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('pg'),
    name: String(raw.name ?? 'Senza nome').trim() || 'Senza nome',
    level: clamp(toInt(raw.level, 1), 1, 30),
    stats,
    baseAc: clamp(toInt(raw.baseAc, 10), 0, 40),
    // Nella vecchia versione hpMax era la base senza bonus Costituzione;
    // nella nuova si chiama hpBase proprio per non confonderli più.
    hpBase: Math.max(1, toInt(raw.hpBase ?? raw.hpMax, 10)),
    currentHp: 0,
    xp: Math.max(0, toInt(raw.xp, 0)),
    active: typeof raw.active === 'boolean' ? raw.active : activeIds.has(raw.id),
  };
  // currentHp 0 è un valore valido (PG a terra), non "mancante".
  pg.currentHp = clamp(toInt(raw.currentHp, maxHp(pg)), 0, maxHp(pg));
  return pg;
}

export function sanitizeCombatant(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const max = Math.max(1, toInt(raw.maxHp, 10));
  return {
    instanceId: typeof raw.instanceId === 'string' && raw.instanceId
      ? raw.instanceId : newId('c'),
    kind: raw.kind === 'player' ? 'player' : 'monster',
    refId: raw.refId ?? null,
    name: String(raw.name ?? 'Sconosciuto'),
    initiative: toInt(raw.initiative, 0),
    dex: clamp(toInt(raw.dex, 10), 1, 30),
    ac: raw.ac === null || raw.ac === undefined ? null : toInt(raw.ac, 10),
    maxHp: max,
    currentHp: clamp(toInt(raw.currentHp, max), 0, max),
    rewardXp: Math.max(0, toInt(raw.rewardXp, 0)),
    xpClaimed: raw.xpClaimed === true,
  };
}

export function sanitizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object') return state;
  state.edition = raw.edition === '5e' ? '5e' : '3.5';
  state.party = (Array.isArray(raw.party) ? raw.party : [])
    .map((pg) => sanitizePg(pg)).filter(Boolean);
  const pgIds = new Set(state.party.map((pg) => pg.id));
  state.combatants = (Array.isArray(raw.combatants) ? raw.combatants : [])
    .map(sanitizeCombatant)
    .filter((c) => c && (c.kind === 'monster' || pgIds.has(c.refId)));
  state.round = Math.max(1, toInt(raw.round, 1));
  state.turnIndex = state.combatants.length
    ? clamp(toInt(raw.turnIndex, 0), 0, state.combatants.length - 1) : 0;
  state.xpPool = Math.max(0, toInt(raw.xpPool, 0));
  state.log = (Array.isArray(raw.log) ? raw.log : [])
    .filter((entry) => entry && typeof entry.text === 'string')
    .slice(0, MAX_LOG_ENTRIES)
    .map((entry) => ({ at: toInt(entry.at, Date.now()), text: entry.text }));
  return state;
}

function readJson(storage, key) {
  try {
    const text = storage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Importa lo stato salvato dalla vecchia versione, se presente. */
export function migrateLegacy(storage) {
  const legacyParty = readJson(storage, LEGACY_KEYS.party);
  const legacyLog = readJson(storage, LEGACY_KEYS.log);
  const legacyActive = readJson(storage, LEGACY_KEYS.activePgs);
  const legacyXp = Number(storage.getItem(LEGACY_KEYS.totalXp));
  const hasLegacy = Array.isArray(legacyParty) || Array.isArray(legacyLog)
    || Number.isFinite(legacyXp) && legacyXp > 0;
  if (!hasLegacy) return null;

  const activeIds = new Set(Array.isArray(legacyActive) ? legacyActive : []);
  const state = defaultState();
  state.party = (Array.isArray(legacyParty) ? legacyParty : [])
    .map((pg) => sanitizePg(
      // I vecchi id erano numerici: li rendiamo stringhe stabili così i
      // riferimenti ai PG attivi continuano a funzionare.
      { ...pg, id: pg?.id !== undefined ? `pg-${pg.id}` : undefined },
      new Set([...activeIds].map((id) => `pg-${id}`)),
    ))
    .filter(Boolean);
  state.xpPool = Math.max(0, toInt(legacyXp, 0));
  state.log = (Array.isArray(legacyLog) ? legacyLog : [])
    .filter((entry) => typeof entry === 'string')
    .slice(0, MAX_LOG_ENTRIES)
    .map((text) => ({ at: Date.now(), text }));
  return state;
}

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    // Storage negato (es. cookie bloccati): si lavora solo in memoria.
    return { getItem: () => null, setItem: () => {} };
  }
}

export function loadState(storage) {
  const store = safeStorage(storage);
  const saved = readJson(store, STORAGE_KEY);
  if (saved) return sanitizeState(saved);
  return migrateLegacy(store) ?? defaultState();
}

export function saveState(state, storage) {
  const store = safeStorage(storage);
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false; // quota piena o storage negato: l'app continua in memoria
  }
}

export function addLog(state, text) {
  state.log.unshift({ at: Date.now(), text });
  if (state.log.length > MAX_LOG_ENTRIES) state.log.length = MAX_LOG_ENTRIES;
}
