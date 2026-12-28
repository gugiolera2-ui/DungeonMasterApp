import test from 'node:test';
import assert from 'node:assert/strict';
import {
  concentrationDc, durationRounds, encounterMultiplier,
  evaluateEncounter, maxHp, slotMaximums, spellSaveDc, xpForCr,
} from '../js/core/rules.js';
import {
  defaultState, exportState, importState, loadState, sanitizeState,
} from '../js/core/state.js';
import { parseRichBlocks, searchMonsters } from '../js/core/data.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
}

test('slot e CD di un Mago di livello 5', () => {
  const mage = sanitizeState({
    characters: [{
      name: 'Test', class: 'Mago', level: 5,
      stats: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
      hpBase: 22,
    }],
    campaigns: [{ name: 'C' }],
  }).characters[0];
  assert.deepEqual(
    [1, 2, 3].map((level) => slotMaximums(mage)[level]), [4, 3, 2]);
  assert.equal(spellSaveDc(mage), 15);
  assert.equal(maxHp(mage), 22 + 5 * 2);
});

test('XP per GS e valutazione incontro', () => {
  assert.equal(xpForCr(0.25), 50);
  assert.equal(xpForCr(10), 5900);
  assert.equal(encounterMultiplier(1, 4), 1);
  assert.equal(encounterMultiplier(4, 4), 2);
  const evaluation = evaluateEncounter(
    [{ cr: 1 }, { cr: 1 }, { cr: 1 }, { cr: 1 }], [3, 3, 3, 3]);
  assert.equal(evaluation.rawXp, 800);
  assert.equal(evaluation.adjustedXp, 1600);
  assert.equal(evaluation.difficulty, 'Mortale');
});

test('durate in round e CD concentrazione', () => {
  assert.equal(durationRounds('Concentrazione, fino a 1 minuto'), 10);
  assert.equal(durationRounds('1 ora'), 600);
  assert.equal(durationRounds('Istantanea'), null);
  assert.equal(concentrationDc(7), 10);
  assert.equal(concentrationDc(30), 15);
});

test('migrazione da DM Assistant e Grimorio insieme', () => {
  const storage = fakeStorage({
    dm_assistant_v2: JSON.stringify({
      version: 2, edition: '5e',
      party: [{
        id: 'pg-1', name: 'Bruenor', level: 4, hpBase: 30, currentHp: 20,
        baseAc: 14, xp: 900,
        stats: { str: 16, dex: 12, con: 15, int: 10, wis: 13, cha: 8 },
      }],
      combatants: [], round: 2, turnIndex: 0, xpPool: 300, log: ['test'],
    }),
    grimorio_v2: JSON.stringify({
      version: 2, theme: 'drago',
      character: {
        name: 'Eldric', class: 'Warlock', level: 5,
        stats: { for: 8, des: 14, cos: 14, int: 12, sag: 10, cha: 18 },
        preparedSpells: ['5e_palla_di_fuoco'],
        slotsUsed: { 3: 1 },
      },
    }),
  });
  const state = loadState(storage);
  assert.equal(state.campaigns[0].xpPool, 300);
  assert.deepEqual(state.campaigns[0].partyIds, ['pg-1']);
  const eldric = state.characters.find((c) => c.name === 'Eldric');
  assert.ok(eldric);
  assert.equal(eldric.stats.cha, 18);
  assert.equal(eldric.stats.dex, 14);
  assert.equal(eldric.slotsUsed[3], 1);
  assert.equal(state.theme, 'drago');
  assert.equal(state.activeCharacterId, eldric.id);
});

test('backup unico: export e import', () => {
  const state = defaultState();
  state.campaigns[0].encounter = { goblin: 4 };
  const restored = importState(exportState(state));
  assert.equal(restored.campaigns[0].encounter.goblin, 4);
  assert.equal(restored.characters[0].name, state.characters[0].name);
});

test('ricerca mostri con sinonimi italiani', () => {
  const monsters = [
    { name: 'Young Red Dragon', type: 'dragon', cr: 10 },
    { name: 'Goblin', type: 'humanoid', cr: 0.25 },
  ];
  assert.equal(searchMonsters(monsters, { query: 'drago' }).length, 1);
  assert.equal(searchMonsters(monsters, { maxCr: 1 }).length, 1);
});

test('dadi cliccabili: espressioni e totale', async () => {
  const { rollDiceExpression } = await import('../js/core/rules.js');
  const seq = [0, 0.5, 0.99];
  let i = 0;
  const result = rollDiceExpression('2d6+3', () => seq[i++]);
  assert.deepEqual(result.rolls, [1, 4]);
  assert.equal(result.total, 8);
  assert.equal(rollDiceExpression('8d6', () => 0).total, 8);
  assert.equal(rollDiceExpression('1d20+5', () => 0.99).total, 25);
  assert.equal(rollDiceExpression('niente'), null);
});

test('ricerca fuzzy: refusi e ordine', async () => {
  const { searchSpells } = await import('../js/core/data.js');
  const spells = [
    { id: 'a', nome: 'Palla di Fuoco', livello: 3, scuola: 'Invocazione', lanciatori: ['mago'], descrizione: 'Esplode.', rituale: false, concentrazione: false },
    { id: 'b', nome: 'Muro di Fuoco', livello: 4, scuola: 'Invocazione', lanciatori: ['mago'], descrizione: 'Brucia.', rituale: false, concentrazione: true },
  ];
  const character = { preparedSpells: [], favoriteSpells: [] };
  const filters = { levels: [], className: 'all', school: 'all', onlyPrepared: false, onlyFavorites: false, onlyRitual: false, onlyConcentration: false };
  assert.equal(searchSpells(spells, { ...filters, query: 'palal fuco' }, character)[0].id, 'a');
  assert.equal(searchSpells(spells, { ...filters, query: 'palla' }, character)[0].id, 'a');
  assert.equal(searchSpells(spells, { ...filters, query: 'xyzq' }, character).length, 0);
  const monsters = [{ name: 'Scheletro', name_en: 'Skeleton', type: 'non morto', cr: 0.25 }];
  assert.equal(searchMonsters(monsters, { query: 'scheltro' }).length, 1);
  assert.equal(searchMonsters(monsters, { query: 'skeleton' }).length, 1);
});

test('descrizioni SRD: tabelle ed elenchi diventano blocchi, niente barre grezze', () => {
  const blocks = parseRichBlocks([
    'Prima riga.', '',
    '| d100 | Effetto |', '|---|---|', '| 01-50 | Nulla |', '| 51-00 | Boom 2d6 |', '',
    '- Uno', '- Due', '',
    'Fine.',
  ].join('\n'));
  assert.deepEqual(blocks.map((b) => b.type), ['p', 'table', 'ul', 'p']);
  assert.deepEqual(blocks[1].head, ['d100', 'Effetto']);
  assert.deepEqual(blocks[1].rows, [['01-50', 'Nulla'], ['51-00', 'Boom 2d6']]);
  assert.deepEqual(blocks[2].items, ['Uno', 'Due']);
});

test('suggerimenti: difficoltà rispettata e nessun mostro ripetuto', async () => {
  const { readFile } = await import('node:fs/promises');
  const { DIFFICULTIES, suggestEncounters } = await import('../js/core/rules.js');
  const all = [];
  for (const f of ['v5_low_cr', 'v5_high_cr']) {
    all.push(...JSON.parse(await readFile(new URL(`../data/monsters/${f}.json`, import.meta.url))));
  }
  for (const difficulty of DIFFICULTIES) {
    for (const party of [[1], [3, 3, 3, 3], [10, 11, 12], [20, 20, 20, 20, 20]]) {
      const found = suggestEncounters(all, party, { difficulty });
      assert.ok(found.length, `${difficulty} ${party}`);
      const ids = found.flatMap((s) => s.rows.map((r) => r.monster.id));
      assert.equal(new Set(ids).size, ids.length);
      found.forEach((s) => assert.equal(s.evaluation.difficulty, difficulty));
    }
  }
  assert.deepEqual(suggestEncounters(all, []), []);
});

test('incontri salvati: restano nel backup, quelli rotti si scartano', () => {
  const state = sanitizeState({ campaigns: [{ name: 'C', savedEncounters: [
    { name: 'Ponte', date: '2026-12-25', monsters: { eagle: 2 } }, { name: 'vuoto' }, null,
  ] }] });
  const [saved, ...rest] = importState(exportState(state)).campaigns[0].savedEncounters;
  assert.equal(rest.length, 0);
  assert.deepEqual(saved.monsters, { eagle: 2 });
});

test('incantatori che conoscono gli incantesimi', async () => {
  const { knowsSpells, maxKnown, maxPrepared, CLASSES } = await import('../js/core/rules.js');
  const pg = (cls, level = 5) => ({ class: cls, level,
    stats: { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 16 } });
  assert.equal(maxKnown(pg('Stregone')), 6);
  assert.equal(maxKnown(pg('Bardo', 20)), 22);
  for (const cls of Object.keys(CLASSES)) {
    assert.equal(knowsSpells(pg(cls)), maxPrepared(pg(cls)) === null, cls);
  }
});
