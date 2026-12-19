// Regole pure: nessuna dipendenza da DOM o storage, così sono testabili.

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_LABELS = {
  str: 'For', dex: 'Des', con: 'Cos', int: 'Int', wis: 'Sag', cha: 'Car',
};

export function abilityMod(score) {
  const value = Number.isFinite(Number(score)) ? Number(score) : 10;
  return Math.floor((value - 10) / 2);
}

export function formatMod(score) {
  const mod = abilityMod(score);
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** PF massimi di un PG: base (dadi vita / scheda) + livello × mod. Costituzione. */
export function maxHp(pg) {
  const level = clamp(Math.trunc(Number(pg.level)) || 1, 1, 30);
  const base = Math.max(1, Math.trunc(Number(pg.hpBase)) || 1);
  return Math.max(1, base + level * abilityMod(pg.stats?.con));
}

export function armorClass(pg) {
  const base = Number.isFinite(Number(pg.baseAc)) ? Number(pg.baseAc) : 10;
  return base + abilityMod(pg.stats?.dex);
}

/** Converte un GS (1/2, "1/4", 0.5, "3") in numero. Restituisce null se illeggibile. */
export function parseCr(cr) {
  if (typeof cr === 'number') return Number.isFinite(cr) ? cr : null;
  if (typeof cr !== 'string') return null;
  const text = cr.trim();
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? null : Number(fraction[1]) / denominator;
  }
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

export function formatCr(cr) {
  const value = parseCr(cr);
  if (value === null) return String(cr ?? '—');
  if (value === 0.125) return '1/8';
  if (value === 0.25) return '1/4';
  if (value === 1 / 3) return '1/3';
  if (value === 0.5) return '1/2';
  return String(value);
}

// Tabella XP standard per GS (la stessa per entrambe le edizioni: è il
// "bottino" che il DM poi divide, non un calcolo ufficiale 3.5 per livello).
const XP_BY_CR = new Map([
  [0, 10], [0.125, 25], [0.25, 50], [1 / 3, 65], [0.5, 100],
  [1, 200], [2, 450], [3, 700], [4, 1100], [5, 1800], [6, 2300],
  [7, 2900], [8, 3900], [9, 5000], [10, 5900], [11, 7200], [12, 8400],
  [13, 10000], [14, 11500], [15, 13000], [16, 15000], [17, 18000],
  [18, 20000], [19, 22000], [20, 25000], [21, 33000], [22, 41000],
  [23, 50000], [24, 62000], [25, 75000], [26, 90000], [27, 105000],
  [28, 120000], [29, 135000], [30, 155000],
]);

export function xpForCr(cr) {
  const value = parseCr(cr);
  if (value === null) return 0;
  if (XP_BY_CR.has(value)) return XP_BY_CR.get(value);
  // GS fuori tabella: interpola sul gradino inferiore più vicino.
  const known = [...XP_BY_CR.keys()].filter((k) => k < value);
  return known.length ? XP_BY_CR.get(Math.max(...known)) : 0;
}

/**
 * PF di un mostro appena entrato in combattimento: tiro sui Dadi Vita
 * (es. "2d8+6") se disponibili, altrimenti variazione ±20% sui PF medi.
 * `random` è iniettabile per i test.
 */
export function rollMonsterHp(monster, random = Math.random) {
  const match = typeof monster.hd === 'string'
    && monster.hd.match(/(\d+)\s*d\s*(\d+)\s*([+-]\s*\d+)?/i);
  if (match) {
    const dice = Number(match[1]);
    const faces = Number(match[2]);
    const bonus = match[3] ? Number(match[3].replace(/\s/g, '')) : 0;
    let total = bonus;
    for (let i = 0; i < dice; i += 1) total += Math.floor(random() * faces) + 1;
    return Math.max(1, total);
  }
  const average = Math.max(1, Number(monster.hp) || 10);
  return Math.max(1, Math.round(average * (0.8 + random() * 0.4)));
}

export function rollInitiative(dexScore, random = Math.random) {
  return Math.floor(random() * 20) + 1 + abilityMod(dexScore);
}

/**
 * Divide il bottino XP tra i destinatari. Il resto della divisione
 * resta nel bottino invece di sparire.
 */
export function splitXp(pool, recipients) {
  const total = Math.max(0, Math.trunc(Number(pool)) || 0);
  const count = Math.max(0, Math.trunc(Number(recipients)) || 0);
  if (count === 0 || total === 0) return { share: 0, remaining: total };
  const share = Math.floor(total / count);
  return { share, remaining: total - share * count };
}

/** Ricerca tollerante: minuscole e senza accenti ("citta" trova "Città"). */
export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}
