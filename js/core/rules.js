// Regole D&D 5e pure di Tavolo Arcano: incantatori, combattimento,
// incontri. Nessuna dipendenza da DOM o storage, così sono testabili.

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_LABELS = {
  str: 'FOR', dex: 'DES', con: 'COS', int: 'INT', wis: 'SAG', cha: 'CAR',
};
export const ABILITY_NAMES = {
  str: 'Forza', dex: 'Destrezza', con: 'Costituzione',
  int: 'Intelligenza', wis: 'Saggezza', cha: 'Carisma',
};

export const CLASSES = {
  Mago: { type: 'full', ability: 'int', cantrips: [3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5] },
  Stregone: { type: 'full', ability: 'cha', cantrips: [4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6] },
  Chierico: { type: 'full', ability: 'wis', cantrips: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5] },
  Druido: { type: 'full', ability: 'wis', cantrips: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4] },
  Bardo: { type: 'full', ability: 'cha', cantrips: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4] },
  Warlock: { type: 'warlock', ability: 'cha', cantrips: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4] },
  Paladino: { type: 'half', ability: 'cha', cantrips: Array(20).fill(0) },
  Ranger: { type: 'half', ability: 'wis', cantrips: Array(20).fill(0) },
  Artificiere: { type: 'artificer', ability: 'int', cantrips: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4] },
  'Guerriero (Eldritch Knight)': { type: 'third', ability: 'int', cantrips: [0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3] },
  'Ladro (Arcane Trickster)': { type: 'third', ability: 'int', cantrips: [0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3] },
};

// Chiave nei dati incantesimi (minuscola) per classe.
export const CLASS_DATA_KEY = {
  Mago: 'mago', Stregone: 'stregone', Chierico: 'chierico', Druido: 'druido',
  Bardo: 'bardo', Warlock: 'warlock', Paladino: 'paladino', Ranger: 'ranger',
  Artificiere: 'artificiere',
  'Guerriero (Eldritch Knight)': 'mago',
  'Ladro (Arcane Trickster)': 'mago',
};

const SLOT_TABLES = {
  full: [
    { 1: 2 }, { 1: 3 }, { 1: 4, 2: 2 }, { 1: 4, 2: 3 }, { 1: 4, 2: 3, 3: 2 },
    { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3, 4: 1 }, { 1: 4, 2: 3, 3: 3, 4: 2 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1, 9: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 1, 7: 1, 8: 1, 9: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 1, 8: 1, 9: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 1, 9: 1 },
  ],
  half: [
    {}, { 1: 2 }, { 1: 3 }, { 1: 3 }, { 1: 4, 2: 2 }, { 1: 4, 2: 2 },
    { 1: 4, 2: 3 }, { 1: 4, 2: 3 }, { 1: 4, 2: 3, 3: 2 }, { 1: 4, 2: 3, 3: 2 },
    { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3, 4: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 1 }, { 1: 4, 2: 3, 3: 3, 4: 2 }, { 1: 4, 2: 3, 3: 3, 4: 2 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 },
  ],
  artificer: [
    { 1: 2 }, { 1: 2 }, { 1: 3 }, { 1: 3 }, { 1: 4, 2: 2 }, { 1: 4, 2: 2 },
    { 1: 4, 2: 3 }, { 1: 4, 2: 3 }, { 1: 4, 2: 3, 3: 2 }, { 1: 4, 2: 3, 3: 2 },
    { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3, 4: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 1 }, { 1: 4, 2: 3, 3: 3, 4: 2 }, { 1: 4, 2: 3, 3: 3, 4: 2 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 },
    { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 }, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2 },
  ],
  third: [
    {}, {}, { 1: 2 }, { 1: 3 }, { 1: 3 }, { 1: 3 }, { 1: 4, 2: 2 }, { 1: 4, 2: 2 },
    { 1: 4, 2: 2 }, { 1: 4, 2: 3 }, { 1: 4, 2: 3 }, { 1: 4, 2: 3 },
    { 1: 4, 2: 3, 3: 2 }, { 1: 4, 2: 3, 3: 2 }, { 1: 4, 2: 3, 3: 2 },
    { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3 }, { 1: 4, 2: 3, 3: 3 },
    { 1: 4, 2: 3, 3: 3, 4: 1 }, { 1: 4, 2: 3, 3: 3, 4: 1 },
  ],
  warlock: [
    { 1: 1 }, { 1: 2 }, { 2: 2 }, { 2: 2 }, { 3: 2 }, { 3: 2 }, { 4: 2 }, { 4: 2 },
    { 5: 2 }, { 5: 2 }, { 5: 3 }, { 5: 3 }, { 5: 3 }, { 5: 3 }, { 5: 3 }, { 5: 3 },
    { 5: 4 }, { 5: 4 }, { 5: 4 }, { 5: 4 },
  ],
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function abilityMod(score) {
  const value = Number.isFinite(Number(score)) ? Number(score) : 10;
  return Math.floor((value - 10) / 2);
}

export function proficiencyBonus(level) {
  return 2 + Math.floor((clamp(level, 1, 20) - 1) / 4);
}

export function classInfo(className) {
  return CLASSES[className] ?? CLASSES.Mago;
}

export function primaryAbility(className) {
  return classInfo(className).ability;
}

export function spellSaveDc(character, abilityKey = primaryAbility(character.class)) {
  return 8 + proficiencyBonus(character.level) + abilityMod(character.stats[abilityKey]);
}

export function spellAttackBonus(character, abilityKey = primaryAbility(character.class)) {
  return proficiencyBonus(character.level) + abilityMod(character.stats[abilityKey]);
}

/** PF massimi: base (dadi vita / scheda) + livello × mod. Costituzione. */
export function maxHp(character) {
  const level = clamp(Math.trunc(Number(character.level)) || 1, 1, 20);
  const base = Math.max(1, Math.trunc(Number(character.hpBase)) || 1);
  return Math.max(1, base + level * abilityMod(character.stats?.con));
}

export function armorClass(character) {
  const base = Number.isFinite(Number(character.baseAc)) ? Number(character.baseAc) : 10;
  return base + abilityMod(character.stats?.dex);
}

export function maxCantrips(character) {
  const table = classInfo(character.class).cantrips;
  return (table[clamp(character.level, 1, 20) - 1] ?? 0) + (character.bonusCantrips || 0);
}

// Incantatori che "conoscono" gli incantesimi (5e 2014): li lanciano con gli
// slot, senza prepararli. Valori: incantesimi conosciuti per livello 1-20.
const THIRD_KNOWN = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];
const KNOWN_SPELLS = {
  Stregone: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  Bardo: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  Warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  Ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
  'Guerriero (Eldritch Knight)': THIRD_KNOWN,
  'Ladro (Arcane Trickster)': THIRD_KNOWN,
};

export function knowsSpells(character) {
  return Object.hasOwn(KNOWN_SPELLS, character.class);
}

/** Incantesimi conosciuti (trucchetti esclusi): riferimento, non un blocco. */
export function maxKnown(character) {
  return KNOWN_SPELLS[character.class]?.[clamp(character.level, 1, 20) - 1] ?? null;
}

/**
 * Numero di incantesimi preparabili secondo le regole base.
 * È un riferimento informativo: l'app non blocca la preparazione oltre
 * il limite, per restare flessibile con talenti e oggetti.
 */
export function maxPrepared(character) {
  const mod = abilityMod(character.stats[primaryAbility(character.class)]);
  const level = character.level;
  switch (character.class) {
    case 'Paladino':
    case 'Artificiere':
      return Math.max(1, Math.floor(level / 2) + mod);
    case 'Mago': case 'Chierico': case 'Druido':
      return Math.max(1, level + mod);
    default:
      return null; // classi che "conoscono" incantesimi: niente preparazione
  }
}

/** Slot massimi per livello (1-9), tenendo conto di bonus e modalità manuale. */
export function slotMaximums(character) {
  const maximums = {};
  const base = SLOT_TABLES[classInfo(character.class).type][clamp(character.level, 1, 20) - 1] ?? {};
  for (let level = 1; level <= 9; level += 1) {
    maximums[level] = character.manualSlotMode
      ? Math.max(0, character.manualSlots?.[level] || 0)
      : (base[level] || 0) + Math.max(0, character.customSlotBonus?.[level] || 0);
  }
  return maximums;
}

/**
 * Risorse di classe con contatore: massimo e tipo di riposo che le
 * ricarica ('short' = riposo breve o lungo, 'long' = solo lungo).
 */
export function resourceDefinitions(character) {
  const { class: cls, level, stats } = character;
  const defs = [];
  const add = (key, label, max, recharge) => {
    if (max > 0) defs.push({ key, label, max, recharge });
  };

  switch (cls) {
    case 'Stregone':
      add('sorceryPoints', 'Punti Stregoneria', level >= 2 ? level : 0, 'long');
      break;
    case 'Chierico':
      add('channelDivinity', 'Incanalare Divinità',
        level < 2 ? 0 : level < 6 ? 1 : level < 18 ? 2 : 3, 'short');
      break;
    case 'Paladino':
      add('channelDivinity', 'Incanalare Divinità', level >= 3 ? 1 : 0, 'short');
      break;
    case 'Druido':
      add('wildShape', 'Forma Selvatica', level >= 2 ? 2 : 0, 'short');
      break;
    case 'Bardo':
      add('bardicInspiration', 'Ispirazione Bardica',
        Math.max(1, abilityMod(stats.cha)), level >= 5 ? 'short' : 'long');
      break;
    case 'Artificiere':
      add('infusions', 'Oggetti infusi',
        level < 2 ? 0 : level < 6 ? 2 : level < 10 ? 3 : level < 14 ? 4 : level < 18 ? 5 : 6,
        'long');
      break;
    case 'Guerriero (Eldritch Knight)':
      add('actionSurge', 'Azione Impetuosa', level >= 17 ? 2 : 1, 'short');
      add('secondWind', 'Secondo Fiato', 1, 'short');
      break;
    default:
      break;
  }
  return defs;
}

/** Liste libere associate alla classe (metamagie, invocazioni, ...). */
export function listDefinitions(className) {
  switch (className) {
    case 'Stregone': return [{ key: 'metamagic', label: 'Metamagie' }];
    case 'Warlock': return [
      { key: 'invocations', label: 'Invocazioni occulte' },
      { key: 'mysticArcanum', label: 'Arcanum Mistico' },
    ];
    case 'Artificiere': return [{ key: 'infusionsKnown', label: 'Infusioni conosciute' }];
    case 'Bardo': return [{ key: 'magicalSecrets', label: 'Segreti Magici' }];
    case 'Ranger': return [
      { key: 'favoredEnemy', label: 'Nemici Prescelti' },
      { key: 'naturalExplorer', label: 'Esploratore Nato' },
    ];
    default: return [];
  }
}

/** Ricerca tollerante: minuscole e senza accenti. */
export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/* ---------------- Combattimento e incontri ---------------- */

export const CONDITIONS = [
  'Accecato', 'Affascinato', 'Afferrato', 'Assordato', 'Avvelenato',
  'Incapacitato', 'Indebolimento', 'Invisibile', 'Paralizzato',
  'Pietrificato', 'Privo di sensi', 'Prono', 'Spaventato', 'Stordito',
  'Trattenuto',
];

export function parseCr(cr) {
  if (typeof cr === 'number') return Number.isFinite(cr) ? cr : null;
  if (typeof cr !== 'string') return null;
  const fraction = cr.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  const value = Number(cr.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

export function formatCr(cr) {
  const value = parseCr(cr);
  if (value === null) return String(cr ?? '—');
  if (value === 0.125) return '1/8';
  if (value === 0.25) return '1/4';
  if (value === 0.5) return '1/2';
  return String(value);
}

const XP_BY_CR = new Map([
  [0, 10], [0.125, 25], [0.25, 50], [0.5, 100], [1, 200], [2, 450],
  [3, 700], [4, 1100], [5, 1800], [6, 2300], [7, 2900], [8, 3900],
  [9, 5000], [10, 5900], [11, 7200], [12, 8400], [13, 10000],
  [14, 11500], [15, 13000], [16, 15000], [17, 18000], [18, 20000],
  [19, 22000], [20, 25000], [21, 33000], [22, 41000], [23, 50000],
  [24, 62000], [25, 75000], [26, 90000], [27, 105000], [28, 120000],
  [29, 135000], [30, 155000],
]);

export function xpForCr(cr) {
  const value = parseCr(cr);
  if (value === null) return 0;
  if (XP_BY_CR.has(value)) return XP_BY_CR.get(value);
  const known = [...XP_BY_CR.keys()].filter((k) => k < value);
  return known.length ? XP_BY_CR.get(Math.max(...known)) : 0;
}

export function rollMonsterHp(monster, random = Math.random) {
  const match = typeof monster.hd === 'string'
    && monster.hd.match(/(\d+)\s*d\s*(\d+)\s*([+-]\s*\d+)?/i);
  if (match) {
    let total = match[3] ? Number(match[3].replace(/\s/g, '')) : 0;
    for (let i = 0; i < Number(match[1]); i += 1) {
      total += Math.floor(random() * Number(match[2])) + 1;
    }
    return Math.max(1, total);
  }
  const average = Math.max(1, Number(monster.hp) || 10);
  return Math.max(1, Math.round(average * (0.8 + random() * 0.4)));
}

/** Tira un'espressione tipo "2d6+3", "1d20+5", "8d6". Null se non valida. */
export function rollDiceExpression(expression, random = Math.random) {
  const match = String(expression ?? '').replace(/\s/g, '')
    .match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!match) return null;
  const count = Math.min(100, Number(match[1]));
  const sides = Number(match[2]);
  const modifier = match[3] ? Number(match[3]) : 0;
  if (count < 1 || sides < 2 || sides > 1000) return null;
  const rolls = Array.from({ length: count },
    () => Math.floor(random() * sides) + 1);
  return {
    expression: `${count}d${sides}${modifier ? (modifier > 0 ? `+${modifier}` : modifier) : ''}`,
    rolls, modifier,
    total: rolls.reduce((sum, roll) => sum + roll, 0) + modifier,
  };
}

export function rollInitiative(dexScore, random = Math.random) {
  return Math.floor(random() * 20) + 1 + abilityMod(dexScore);
}

export function splitXp(pool, recipients) {
  const total = Math.max(0, Math.trunc(Number(pool)) || 0);
  const count = Math.max(0, Math.trunc(Number(recipients)) || 0);
  if (!count || !total) return { share: 0, remaining: total };
  const share = Math.floor(total / count);
  return { share, remaining: total - share * count };
}

// Soglie XP per personaggio (facile, medio, difficile, mortale).
const ENCOUNTER_THRESHOLDS = [
  [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400],
  [125, 250, 375, 500], [250, 500, 750, 1100], [300, 600, 900, 1400],
  [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400],
  [600, 1200, 1900, 2800], [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500],
  [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700],
];

export function encounterMultiplier(monsterCount, partySize) {
  let multiplier;
  if (monsterCount <= 1) multiplier = 1;
  else if (monsterCount === 2) multiplier = 1.5;
  else if (monsterCount <= 6) multiplier = 2;
  else if (monsterCount <= 10) multiplier = 2.5;
  else if (monsterCount <= 14) multiplier = 3;
  else multiplier = 4;
  // Gruppi piccoli affrontano incontri più duri, gruppi grandi più facili.
  if (partySize > 0 && partySize < 3) multiplier = Math.min(4, multiplier * 1.5);
  if (partySize >= 6) multiplier = Math.max(0.5, multiplier / 1.5);
  return multiplier;
}

/**
 * Valuta un incontro: XP grezzi, XP aggiustati col moltiplicatore e
 * difficoltà rispetto alle soglie del gruppo.
 */
export function evaluateEncounter(monsters, partyLevels) {
  const rawXp = monsters.reduce((sum, m) => sum + (m.xp ?? xpForCr(m.cr)), 0);
  const multiplier = encounterMultiplier(monsters.length, partyLevels.length);
  const adjustedXp = Math.round(rawXp * multiplier);
  const thresholds = [0, 0, 0, 0];
  for (const level of partyLevels) {
    const row = ENCOUNTER_THRESHOLDS[clamp(level, 1, 20) - 1];
    row.forEach((value, i) => { thresholds[i] += value; });
  }
  const labels = ['Facile', 'Medio', 'Difficile', 'Mortale'];
  let difficulty = 'Banale';
  thresholds.forEach((threshold, i) => {
    if (adjustedXp >= threshold && threshold > 0) difficulty = labels[i];
  });
  return { rawXp, adjustedXp, multiplier, thresholds, difficulty };
}

/** Durata di un incantesimo in round, se ricavabile dal testo. */
export function durationRounds(durationText) {
  const text = normalizeText(durationText);
  if (!text || text.includes('istantanea') || text.includes('speciale')) return null;
  const match = text.match(/(\d+)\s*(round|minut|ora|ore|giorn)/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (match[2].startsWith('round')) return amount;
  if (match[2].startsWith('minut')) return amount * 10;
  if (match[2].startsWith('ora') || match[2] === 'ore') return amount * 600;
  return amount * 14400;
}

/** CD del tiro salvezza per mantenere la concentrazione. */
export function concentrationDc(damage) {
  return Math.max(10, Math.floor(Math.max(0, damage) / 2));
}

/* ---- Suggerimento di incontri ---- */

export const DIFFICULTIES = ['Facile', 'Medio', 'Difficile', 'Mortale'];

// Forme di incontro: quanti mostri per ciascuna specie.
const SHAPES = [
  () => [1],
  () => [2],
  (rnd) => [3 + Math.floor(rnd() * 4)],
  (rnd) => [1, 2 + Math.floor(rnd() * 4)],
  () => [1, 1],
];

/**
 * Propone fino a `count` incontri della difficoltà chiesta per il gruppo.
 * Niente mostri con GS oltre il livello medio (+3 se è uno solo).
 */
export function suggestEncounters(monsters, partyLevels,
  { difficulty = 'Medio', type = 'all', count = 3, random = Math.random } = {}) {
  if (!partyLevels.length) return [];
  const average = partyLevels.reduce((a, b) => a + b, 0) / partyLevels.length;
  const pool = monsters.filter((m) => (type === 'all' || m.type === type)
    && parseCr(m.cr) !== null && parseCr(m.cr) <= average + 3);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const found = [];
  const used = new Set();
  for (let shape = 0, tries = 0; found.length < count && tries < 6000; tries += 1) {
    // Dopo troppi tentativi a vuoto si passa alla forma successiva.
    if (tries % 400 === 399) shape += 1;
    const sizes = SHAPES[(shape + found.length) % SHAPES.length](random);
    const maxCr = sizes.length === 1 && sizes[0] === 1 ? average + 3 : average;
    const candidates = pool.filter((m) => parseCr(m.cr) <= maxCr && !used.has(m.id));
    if (candidates.length < sizes.length) continue;
    const rows = sizes.map((qty) => ({ monster: pick(candidates), qty }));
    if (rows.length > 1) {
      if (rows[0].monster.id === rows[1].monster.id) continue;
      // Un capo con scorta: il primo dev'essere il più forte.
      if (rows[1].qty > 1 && parseCr(rows[0].monster.cr) <= parseCr(rows[1].monster.cr)) continue;
    }
    const list = rows.flatMap((row) => Array(row.qty).fill(row.monster));
    const evaluation = evaluateEncounter(list, partyLevels);
    if (evaluation.difficulty !== difficulty) continue;
    // "Mortale" non ha un tetto: oltre una volta e mezza la soglia è strage.
    if (difficulty === 'Mortale' && evaluation.adjustedXp > evaluation.thresholds[3] * 1.5) continue;
    rows.forEach((row) => used.add(row.monster.id));
    found.push({ rows, evaluation });
  }
  return found;
}
