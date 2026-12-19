import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  abilityMod, armorClass, formatCr, maxHp, normalizeText, parseCr,
  rollMonsterHp, splitXp, xpForCr,
} from '../js/core/rules.js';
import { loadState, migrateLegacy, sanitizePg, sanitizeState } from '../js/core/state.js';
import { searchDatabase } from '../js/core/data.js';

test('modificatore di caratteristica', () => {
  assert.equal(abilityMod(10), 0);
  assert.equal(abilityMod(14), 2);
  assert.equal(abilityMod(9), -1);
  assert.equal(abilityMod('niente'), 0);
});

test('PF massimi: base + livello × mod. Cos, contato una volta sola', () => {
  const pg = { level: 5, hpBase: 30, stats: { con: 14, dex: 12 }, baseAc: 12 };
  assert.equal(maxHp(pg), 40);
  assert.equal(armorClass(pg), 13);
});

test('GS in frazione, stringa e decimale', () => {
  assert.equal(parseCr('1/2'), 0.5);
  assert.equal(parseCr(0.25), 0.25);
  assert.equal(parseCr('3'), 3);
  assert.equal(parseCr('boh'), null);
  assert.equal(formatCr(0.5), '1/2');
  assert.equal(formatCr('1/3'), '1/3');
});

test('XP per GS, tabella completa', () => {
  assert.equal(xpForCr('1/2'), 100);
  assert.equal(xpForCr(4), 1100);
  assert.equal(xpForCr(5), 1800);
  assert.equal(xpForCr(13), 10000);
  assert.equal(xpForCr(20), 25000);
  assert.equal(xpForCr('boh'), 0);
});

test('PF mostro dai Dadi Vita, mai sotto 1', () => {
  assert.equal(rollMonsterHp({ hd: '2d8+6', hp: 15 }, () => 0), 8);
  assert.equal(rollMonsterHp({ hd: '1d4-10', hp: 1 }, () => 0), 1);
  assert.equal(rollMonsterHp({ hp: 10 }, () => 0.5), 10);
});

test('divisione XP: il resto resta nel bottino', () => {
  assert.deepEqual(splitXp(100, 3), { share: 33, remaining: 1 });
  assert.deepEqual(splitXp(100, 0), { share: 0, remaining: 100 });
  assert.deepEqual(splitXp(0, 4), { share: 0, remaining: 0 });
});

test('ricerca senza accenti e maiuscole', () => {
  assert.equal(normalizeText('Città'), 'citta');
  const database = {
    monsters: [{ id: 'a', name: 'Orco', edition: '3.5', type: 'umanoide' }],
    spells: [{ id: 'b', name: 'Palla di fuoco', edition: '3.5', school: 'Invocazione', classes: ['Mago'] }],
  };
  const found = searchDatabase(database, { edition: '3.5', type: 'all', query: 'mago' });
  assert.equal(found.monsters.length, 0);
  assert.equal(found.spells.length, 1);
  const orc = searchDatabase(
    { monsters: [{ id: 'o', name: 'Orc Warrior', edition: '3.5' }], spells: [] },
    { edition: '3.5', type: 'all', query: 'orco guerriero' },
  );
  assert.equal(orc.monsters.length, 1);
});

test('un PG a 0 PF resta a 0 PF', () => {
  const pg = sanitizePg({ name: 'Caduto', hpBase: 10, currentHp: 0, stats: {} });
  assert.equal(pg.currentHp, 0);
});

test('stato corrotto non blocca l\'avvio', () => {
  const state = sanitizeState({ party: 'no', combatants: [null, { name: 'X' }], xpPool: -5 });
  assert.deepEqual(state.party, []);
  assert.equal(state.combatants.length, 1);
  assert.equal(state.xpPool, 0);
});

function fakeStorage(entries) {
  return {
    getItem: (key) => entries[key] ?? null,
    setItem: (key, value) => { entries[key] = value; },
  };
}

test('migrazione dalla vecchia versione senza perdere dati', () => {
  const storage = fakeStorage({
    dm_party: JSON.stringify([{
      id: 123, name: 'Aria', level: 3, hpMax: 20, currentHp: 0,
      baseAc: 12, xp: 900, stats: { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10 },
    }]),
    dm_active_pgs: JSON.stringify([123]),
    dm_total_xp: '450',
    dm_log: JSON.stringify(['[21:00] Sessione iniziata']),
  });
  const state = migrateLegacy(storage);
  assert.equal(state.party[0].id, 'pg-123');
  assert.equal(state.party[0].active, true);
  assert.equal(state.party[0].hpBase, 20);
  assert.equal(state.party[0].currentHp, 0);
  assert.equal(maxHp(state.party[0]), 26);
  assert.equal(state.xpPool, 450);
  assert.equal(state.log[0].text, '[21:00] Sessione iniziata');
  assert.equal(loadState(storage).party.length, 1);
});
