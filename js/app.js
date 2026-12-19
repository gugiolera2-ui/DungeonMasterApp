// DM Assistant — interfaccia.
// Tutta la logica di regole sta in core/rules.js, lo stato e la sua
// persistenza in core/state.js, il caricamento dati in core/data.js.
// Qui restano solo rendering e gestione degli eventi (delegati, niente
// funzioni globali né onclick inline).

import {
  ABILITIES, ABILITY_LABELS, armorClass, clamp, formatCr, formatMod,
  maxHp, rollInitiative, rollMonsterHp, splitXp, xpForCr,
} from './core/rules.js';
import { addLog, loadState, newId, sanitizePg, saveState } from './core/state.js';
import { loadDatabase, searchDatabase } from './core/data.js';

const state = loadState();
let database = { monsters: [], spells: [] };
const ui = { tab: 'search', typeFilter: 'all', query: '' };

const $ = (selector) => document.querySelector(selector);
const els = {
  warning: $('#data-warning'),
  edition: $('#edition-filter'),
  searchBar: $('#search-bar'),
  results: $('#results-list'),
  combatList: $('#combat-list'),
  roundLabel: $('#round-label'),
  xpDisplay: $('#xp-display'),
  sessionLog: $('#session-log'),
  partyList: $('#party-list'),
  partySummary: $('#party-summary'),
  partyXp: $('#party-xp'),
  detailDialog: $('#detail-dialog'),
  detailContent: $('#detail-content'),
  xpDialog: $('#xp-dialog'),
  xpSummary: $('#xp-dialog-summary'),
  xpList: $('#xp-dialog-list'),
};

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function persist() { saveState(state); }
function log(text) { addLog(state, text); }

let noticeTimer;
function showNotice(text) {
  els.warning.textContent = text;
  els.warning.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { els.warning.hidden = true; }, 4500);
}

/* ---------------- Navigazione ---------------- */

function switchTab(tab) {
  ui.tab = tab;
  for (const name of ['search', 'combat', 'pg']) {
    $(`#section-${name}`).hidden = name !== tab;
  }
  document.querySelectorAll('[data-tab]').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });
}

document.querySelector('.bottom-nav').addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (button) switchTab(button.dataset.tab);
});

els.edition.value = state.edition;
els.edition.addEventListener('change', () => {
  state.edition = els.edition.value;
  persist();
  renderSearch();
});

/* ---------------- Ricerca ---------------- */

els.searchBar.addEventListener('input', () => {
  ui.query = els.searchBar.value;
  renderSearch();
});

document.querySelector('.segmented').addEventListener('click', (event) => {
  const button = event.target.closest('[data-type-filter]');
  if (!button) return;
  ui.typeFilter = button.dataset.typeFilter;
  document.querySelectorAll('[data-type-filter]').forEach((b) => {
    b.classList.toggle('active', b === button);
  });
  renderSearch();
});

function renderSearch() {
  const { monsters, spells } = searchDatabase(database, {
    edition: state.edition, type: ui.typeFilter, query: ui.query,
  });
  if (!monsters.length && !spells.length) {
    els.results.innerHTML = '<p class="empty">Nessun risultato. Prova con un altro termine.</p>';
    return;
  }
  const monsterCards = monsters.map((m) => `
    <button type="button" class="result-card" data-detail="monster" data-id="${esc(m.id)}">
      <span><b>${esc(m.name)}</b>
        <span class="meta">${esc([m.type, m.subtype].filter(Boolean).join(' · '))}
        · PF ${esc(m.hp)} · CA ${esc(m.ac)}</span></span>
      <span class="badge">GS ${esc(formatCr(m.cr))}</span>
    </button>`).join('');
  const spellCards = spells.map((s) => `
    <button type="button" class="result-card spell" data-detail="spell" data-id="${esc(s.id)}">
      <span><b>${esc(s.name)}</b>
        <span class="meta">${esc(s.school)} · ${esc(s.casting_time)}</span></span>
      <span class="badge">Liv. ${esc(s.level)}</span>
    </button>`).join('');
  els.results.innerHTML = `
    ${monsters.length ? `<h3 class="results-heading">🐉 Mostri (${monsters.length})</h3>${monsterCards}` : ''}
    ${spells.length ? `<h3 class="results-heading spells">✨ Incantesimi (${spells.length})</h3>${spellCards}` : ''}`;
}

els.results.addEventListener('click', (event) => {
  const card = event.target.closest('[data-detail]');
  if (card) openDetail(card.dataset.detail, card.dataset.id);
});

/* ---------------- Scheda dettaglio ---------------- */

function detailRows(rows) {
  const present = rows.filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!present.length) return '';
  return `<div class="detail-grid">${present.map(([label, value]) =>
    `<div><b>${esc(label)}:</b> ${esc(value)}</div>`).join('')}</div>`;
}

function listText(value) {
  if (!value) return '';
  return Array.isArray(value) ? value.join(', ') : String(value);
}

function abilityTable(abilities) {
  if (!abilities) return '';
  return `<div class="ability-table">${ABILITIES.map((ability) => `
    <div>
      <div class="label">${ABILITY_LABELS[ability]}</div>
      <div class="score">${esc(abilities[ability] ?? '—')}</div>
      <div class="mod">${abilities[ability] === undefined ? '' : formatMod(abilities[ability])}</div>
    </div>`).join('')}</div>`;
}

function namedEntries(title, entries, describe) {
  if (!Array.isArray(entries) || !entries.length) return '';
  const items = entries.map((entry) => {
    if (typeof entry === 'string') return `<p>${esc(entry)}</p>`;
    return `<p><b>${esc(entry.name)}.</b> ${esc(describe(entry))}</p>`;
  }).join('');
  return `<div class="detail-section"><h4>${esc(title)}</h4>${items}</div>`;
}

function monsterDetail(m) {
  const saves = m.saves
    ? `Tempra ${m.saves.fort}, Riflessi ${m.saves.ref}, Volontà ${m.saves.will}`
    : Object.entries(m.saving_throws ?? {})
      .map(([k, v]) => `${ABILITY_LABELS[k] ?? k} ${v}`).join(', ');
  return `
    <h3>🐉 ${esc(m.name)}</h3>
    <p class="muted">${esc(m.edition)} · GS ${esc(formatCr(m.cr))} (${xpForCr(m.cr)} XP)
      · ${esc([m.size, m.type, m.subtype].filter(Boolean).join(' '))}
      ${m.alignment ? `· ${esc(m.alignment)}` : ''}</p>
    ${detailRows([
      ['PF', m.hp], ['Dadi Vita', m.hd], ['CA', m.ac],
      ['CA contatto', m.touch_ac], ['CA impreparato', m.flat_footed_ac],
      ['Velocità', m.speed], ['BAB', m.bab], ['Tiri salvezza', saves],
      ['Abilità', listText(m.skills)], ['Sensi', m.senses],
      ['Linguaggi', listText(m.languages)],
      ['Resistenze', listText(m.damage_resistances)],
      ['Immunità', listText(m.damage_immunities ?? m.immunities)],
      ['Immunità condizioni', listText(m.condition_immunities)],
      ['Vulnerabilità', listText(m.damage_vulnerabilities)],
      ['Riduzione danno', m.damage_reduction
        ? `${m.damage_reduction.amount}/${listText(m.damage_reduction.bypass)}` : ''],
      ['Ambiente', listText(m.environment)],
    ])}
    ${abilityTable(m.abilities)}
    ${namedEntries('Attacchi', m.attacks, (a) =>
      `${a.attack_bonus !== undefined ? `${a.attack_bonus >= 0 ? '+' : ''}${a.attack_bonus} ` : ''}${a.damage ?? ''}${a.type ? ` (${a.type})` : ''}${a.crit_range ? `, critico ${a.crit_range.join('-')}/×${a.crit_multiplier ?? 2}` : ''}`)}
    ${namedEntries('Azioni', m.actions, (a) => a.desc ?? '')}
    ${namedEntries('Capacità speciali', m.special_abilities, (a) => a.desc ?? '')}
    ${namedEntries('Qualità speciali', m.special_qualities, (a) => a.desc ?? '')}
    <form id="add-monster-form" class="qty-row">
      <label for="monster-qty">Quanti</label>
      <input id="monster-qty" type="number" min="1" max="20" value="1">
      <button type="submit" class="btn btn-purple">⚔️ Porta in battaglia</button>
    </form>`;
}

function spellDetail(s) {
  return `
    <h3>✨ ${esc(s.name)}</h3>
    <p class="muted">${esc(s.edition)} · Livello ${esc(s.level)} · ${esc(s.school)}
      ${s.subschool ? `(${esc(s.subschool)})` : ''}
      ${s.concentration ? '· Concentrazione' : ''}${s.ritual ? '· Rituale' : ''}</p>
    ${detailRows([
      ['Tempo di lancio', s.casting_time], ['Gittata', s.range],
      ['Componenti', s.components], ['Durata', s.duration],
      ['Bersaglio', s.target], ['Area', s.area], ['Effetto', s.effect],
      ['Tiro salvezza', s.saving_throw],
      ['Resistenza incantesimi', s.spell_resistance === undefined
        ? '' : (s.spell_resistance ? 'Sì' : 'No')],
      ['Classi', listText(s.classes)],
      ['Descrittori', listText(s.descriptors)],
      ['Focus', s.focus ?? s.divine_focus],
    ])}
    <p>${esc(s.desc)}</p>`;
}

function openDetail(type, id) {
  const item = (type === 'monster' ? database.monsters : database.spells)
    .find((entry) => entry.id === id);
  if (!item) return;
  els.detailContent.innerHTML = type === 'monster' ? monsterDetail(item) : spellDetail(item);
  els.detailDialog.showModal();
  if (type === 'monster') {
    $('#add-monster-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const qty = clamp(Math.trunc(Number($('#monster-qty').value)) || 1, 1, 20);
      addMonsters(item, qty);
      els.detailDialog.close();
      switchTab('combat');
    });
  }
}

document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]') || event.target === dialog) dialog.close();
  });
});

/* ---------------- Combattimento ---------------- */

function addMonsters(monster, qty) {
  const existing = state.combatants
    .filter((c) => c.kind === 'monster' && c.refId === monster.id).length;
  for (let i = 0; i < qty; i += 1) {
    const hp = rollMonsterHp(monster);
    const number = existing + i + 1;
    state.combatants.push({
      instanceId: newId('c'),
      kind: 'monster',
      refId: monster.id,
      name: qty > 1 || existing > 0 ? `${monster.name} #${number}` : monster.name,
      initiative: 0,
      dex: monster.abilities?.dex ?? 10,
      ac: monster.ac ?? null,
      maxHp: hp,
      currentHp: hp,
      rewardXp: xpForCr(monster.cr),
      xpClaimed: false,
    });
  }
  log(`Aggiunti ${qty} × ${monster.name} al combattimento`);
  persist();
  renderCombat();
}

function playerCombatant(pg) {
  return {
    instanceId: newId('c'),
    kind: 'player',
    refId: pg.id,
    name: pg.name,
    initiative: 0,
    dex: pg.stats.dex,
    ac: armorClass(pg),
    maxHp: maxHp(pg),
    currentHp: pg.currentHp,
    rewardXp: 0,
    xpClaimed: false,
  };
}

/** Tiene allineata la copia in combattimento con la scheda del PG. */
function syncCombatantWithPg(pg) {
  const combatant = state.combatants
    .find((c) => c.kind === 'player' && c.refId === pg.id);
  if (!combatant) return;
  combatant.name = pg.name;
  combatant.dex = pg.stats.dex;
  combatant.ac = armorClass(pg);
  combatant.maxHp = maxHp(pg);
  combatant.currentHp = clamp(pg.currentHp, 0, combatant.maxHp);
}

function removeCombatant(instanceId) {
  const index = state.combatants.findIndex((c) => c.instanceId === instanceId);
  if (index === -1) return;
  state.combatants.splice(index, 1);
  if (index < state.turnIndex) state.turnIndex -= 1;
  state.turnIndex = state.combatants.length
    ? clamp(state.turnIndex, 0, state.combatants.length - 1) : 0;
}

function renderCombat() {
  const activeCount = state.party.filter((pg) => pg.active).length;
  els.roundLabel.textContent = state.combatants.length ? `Round ${state.round}` : '';
  els.xpDisplay.textContent =
    `XP bottino: ${state.xpPool} · PG attivi: ${activeCount}`;

  if (!state.combatants.length) {
    els.combatList.innerHTML = `<div class="card empty">
      <h3>Nessun combattente</h3>
      <p>Aggiungi mostri dalla ricerca o i PG attivi dal party.</p></div>`;
  } else {
    els.combatList.innerHTML = state.combatants.map((c, index) => {
      const percent = Math.round((c.currentHp / c.maxHp) * 100);
      const health = c.currentHp === 0 ? 'defeated'
        : percent < 25 ? 'critical' : percent < 50 ? 'hurt' : '';
      return `
      <article class="card combatant ${c.kind === 'player' ? 'player' : ''} ${health}
               ${index === state.turnIndex ? 'current-turn' : ''}"
               data-instance="${esc(c.instanceId)}">
        <div class="row-between">
          <span>
            <span class="badge">#${esc(c.initiative)}</span>
            <b class="name">${esc(c.name)}</b>
            ${c.kind === 'player' ? '<span class="tag">PG</span>' : ''}
            ${c.currentHp === 0 ? '<span class="tag defeated-tag">A terra</span>' : ''}
          </span>
          <span><b>${c.currentHp} / ${c.maxHp} PF</b>
            ${c.ac !== null ? `<span class="muted">· CA ${esc(c.ac)}</span>` : ''}</span>
        </div>
        <div class="hp-bar"><div class="${health}" style="width:${percent}%"></div></div>
        <div class="hp-controls">
          <button type="button" class="btn btn-ghost" data-action="hp" data-amount="-1">-1</button>
          <button type="button" class="btn btn-ghost" data-action="hp" data-amount="-5">-5</button>
          <button type="button" class="btn btn-ghost" data-action="hp" data-amount="-10">-10</button>
          <button type="button" class="btn btn-ghost" data-action="hp" data-amount="5">+5</button>
          <input type="number" min="1" placeholder="Q.tà" aria-label="Quantità personalizzata"
                 data-custom-amount>
          <button type="button" class="btn btn-danger btn-small" data-action="custom-damage">Danno</button>
          <button type="button" class="btn btn-teal btn-small" data-action="custom-heal">Cura</button>
          <span class="spacer"></span>
          ${c.kind === 'monster' && c.currentHp === 0 && !c.xpClaimed
            ? `<button type="button" class="btn btn-gold btn-small" data-action="claim-xp">
                 💰 Riscuoti ${c.rewardXp} XP</button>` : ''}
          <label class="muted">Iniz.
            <input type="number" class="initiative-input" value="${esc(c.initiative)}"
                   data-initiative aria-label="Iniziativa di ${esc(c.name)}"></label>
          <button type="button" class="icon-btn" data-action="remove"
                  aria-label="Rimuovi ${esc(c.name)}">✖</button>
        </div>
      </article>`;
    }).join('');
  }
  renderLog();
}

function renderLog() {
  els.sessionLog.innerHTML = state.log.length
    ? state.log.map((entry) => {
      const time = new Date(entry.at);
      const label = `${time.getHours()}:${String(time.getMinutes()).padStart(2, '0')}`;
      return `<div>[${label}] ${esc(entry.text)}</div>`;
    }).join('')
    : '<div>Il diario è vuoto. Gli eventi della sessione appariranno qui.</div>';
}

function changeHp(combatant, amount) {
  combatant.currentHp = clamp(combatant.currentHp + amount, 0, combatant.maxHp);
  if (combatant.kind === 'player') {
    const pg = state.party.find((p) => p.id === combatant.refId);
    if (pg) pg.currentHp = combatant.currentHp;
  }
  if (combatant.currentHp === 0 && amount < 0) {
    log(`${combatant.name} è a terra${combatant.kind === 'monster'
      ? ` (${combatant.rewardXp} XP da riscuotere)` : ''}`);
  }
  persist();
  renderCombat();
  renderParty();
}

els.combatList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const card = button.closest('[data-instance]');
  const combatant = state.combatants.find((c) => c.instanceId === card.dataset.instance);
  if (!combatant) return;

  if (button.dataset.action === 'hp') {
    changeHp(combatant, Number(button.dataset.amount));
  } else if (button.dataset.action === 'custom-damage'
      || button.dataset.action === 'custom-heal') {
    const input = card.querySelector('[data-custom-amount]');
    const amount = Math.abs(Math.trunc(Number(input.value)) || 0);
    if (amount) changeHp(combatant, button.dataset.action === 'custom-damage' ? -amount : amount);
  } else if (button.dataset.action === 'claim-xp') {
    combatant.xpClaimed = true;
    state.xpPool += combatant.rewardXp;
    log(`Sconfitto ${combatant.name} (+${combatant.rewardXp} XP nel bottino)`);
    removeCombatant(combatant.instanceId);
    persist();
    renderCombat();
  } else if (button.dataset.action === 'remove') {
    removeCombatant(combatant.instanceId);
    persist();
    renderCombat();
  }
});

els.combatList.addEventListener('change', (event) => {
  const input = event.target.closest('[data-initiative]');
  if (!input) return;
  const card = input.closest('[data-instance]');
  const combatant = state.combatants.find((c) => c.instanceId === card.dataset.instance);
  if (!combatant) return;
  const currentId = state.combatants[state.turnIndex]?.instanceId;
  combatant.initiative = Math.trunc(Number(input.value)) || 0;
  sortByInitiative();
  state.turnIndex = Math.max(0,
    state.combatants.findIndex((c) => c.instanceId === currentId));
  persist();
  renderCombat();
});

function sortByInitiative() {
  state.combatants.sort((a, b) =>
    b.initiative - a.initiative
    || (b.dex - a.dex)
    || a.name.localeCompare(b.name));
}

$('#roll-initiative-btn').addEventListener('click', () => {
  if (!state.combatants.length) return showNotice('Aggiungi prima dei combattenti.');
  for (const c of state.combatants) c.initiative = rollInitiative(c.dex);
  sortByInitiative();
  state.round = 1;
  state.turnIndex = 0;
  log('Tirata iniziativa di gruppo');
  persist();
  renderCombat();
});

$('#next-turn-btn').addEventListener('click', () => {
  if (!state.combatants.length) return showNotice('Nessun combattente in campo.');
  // Avanza saltando chi è a terra, se c'è ancora qualcuno in piedi.
  const anyoneStanding = state.combatants.some((c) => c.currentHp > 0);
  for (let step = 0; step < state.combatants.length; step += 1) {
    state.turnIndex += 1;
    if (state.turnIndex >= state.combatants.length) {
      state.turnIndex = 0;
      state.round += 1;
      log(`Inizia il round ${state.round}`);
    }
    if (!anyoneStanding || state.combatants[state.turnIndex].currentHp > 0) break;
  }
  persist();
  renderCombat();
});

$('#add-party-btn').addEventListener('click', () => {
  const active = state.party.filter((pg) => pg.active);
  if (!active.length) {
    showNotice('Nessun PG attivo: attiva qualcuno dalla scheda PG.');
    return switchTab('pg');
  }
  const inCombat = new Set(state.combatants
    .filter((c) => c.kind === 'player').map((c) => c.refId));
  const toAdd = active.filter((pg) => !inCombat.has(pg.id));
  if (!toAdd.length) return showNotice('I PG attivi sono già in combattimento.');
  state.combatants.push(...toAdd.map(playerCombatant));
  log(`Aggiunti ${toAdd.length} PG al combattimento`);
  persist();
  renderCombat();
});

$('#reset-combat-btn').addEventListener('click', () => {
  if (!state.combatants.some((c) => c.kind === 'monster')) {
    return showNotice('Non ci sono mostri da rimuovere.');
  }
  if (!confirm('Rimuovere tutti i mostri dal combattimento? I PG restano.')) return;
  const currentId = state.combatants[state.turnIndex]?.instanceId;
  state.combatants = state.combatants.filter((c) => c.kind === 'player');
  state.turnIndex = Math.max(0,
    state.combatants.findIndex((c) => c.instanceId === currentId));
  log('Combattimento resettato (mostri rimossi)');
  persist();
  renderCombat();
});

$('#clear-log-btn').addEventListener('click', () => {
  if (!state.log.length || !confirm('Cancellare il diario di sessione?')) return;
  state.log = [];
  persist();
  renderLog();
});

/* ---------------- XP ---------------- */

$('#assign-xp-btn').addEventListener('click', () => {
  const active = state.party.filter((pg) => pg.active);
  if (state.xpPool === 0) return showNotice('Nessun XP nel bottino da assegnare.');
  if (!active.length) {
    showNotice('Nessun PG attivo a cui assegnare gli XP.');
    return switchTab('pg');
  }
  els.xpSummary.textContent =
    `Bottino: ${state.xpPool} XP. Scegli chi li riceve: la divisione è in parti uguali e il resto resta nel bottino.`;
  els.xpList.innerHTML = active.map((pg) => `
    <label class="xp-choice">
      <input type="checkbox" value="${esc(pg.id)}" checked>
      <span><b>${esc(pg.name)}</b> · Liv. ${pg.level} · XP attuali ${pg.xp}</span>
    </label>`).join('');
  els.xpDialog.showModal();
});

$('#xp-confirm-btn').addEventListener('click', () => {
  const selectedIds = [...els.xpList.querySelectorAll('input:checked')]
    .map((input) => input.value);
  if (!selectedIds.length) return showNotice('Seleziona almeno un PG.');
  const { share, remaining } = splitXp(state.xpPool, selectedIds.length);
  if (share === 0) return showNotice('Bottino troppo piccolo per dividerlo tra tutti i selezionati.');
  const names = [];
  for (const id of selectedIds) {
    const pg = state.party.find((p) => p.id === id);
    if (pg) { pg.xp += share; names.push(pg.name); }
  }
  state.xpPool = remaining;
  log(`Assegnati ${share} XP a: ${names.join(', ')}`);
  els.xpDialog.close();
  persist();
  renderCombat();
  renderParty();
});

/* ---------------- Party ---------------- */

function renderParty() {
  const active = state.party.filter((pg) => pg.active);
  els.partyXp.textContent = `XP bottino: ${state.xpPool}`;
  els.partySummary.textContent = state.party.length
    ? `PG totali: ${state.party.length} · Attivi in sessione: ${active.length}`
    : 'Nessun personaggio: crea il primo eroe qui sopra.';

  els.partyList.innerHTML = state.party.map((pg) => {
    const max = maxHp(pg);
    const inCombat = state.combatants
      .some((c) => c.kind === 'player' && c.refId === pg.id);
    return `
    <article class="card pg-card ${pg.active ? 'active' : ''}" data-pg="${esc(pg.id)}">
      <div class="row-between">
        <input class="pg-name" type="text" maxlength="60" value="${esc(pg.name)}"
               data-field="name" aria-label="Nome del personaggio">
        <span>
          <button type="button" class="toggle-btn ${pg.active ? 'on' : ''}" data-action="toggle-active">
            ${pg.active ? '✅ Attivo' : '⏸️ Inattivo'}</button>
          <button type="button" class="icon-btn" data-action="delete-pg"
                  aria-label="Elimina ${esc(pg.name)}">✖</button>
        </span>
      </div>
      <p class="pg-meta">
        <span>Livello ${pg.level}</span><span>XP ${pg.xp}</span>
        ${inCombat ? '<span>⚔️ In combattimento</span>' : ''}
      </p>
      <div class="derived">
        <div><div>❤️ Punti Ferita</div>
          <div class="value">${pg.currentHp} / ${max}</div></div>
        <div><div>🛡️ Classe Armatura</div>
          <div class="value">${armorClass(pg)}</div>
          <div class="muted">base ${pg.baseAc} + Des ${formatMod(pg.stats.dex)}</div></div>
      </div>
      <div class="field-grid">
        <label>Livello<input type="number" min="1" max="30" value="${pg.level}" data-field="level"></label>
        <label>PF attuali<input type="number" min="0" value="${pg.currentHp}" data-field="currentHp"></label>
        <label>PF base (senza Cos)<input type="number" min="1" value="${pg.hpBase}" data-field="hpBase"></label>
        <label>CA base<input type="number" value="${pg.baseAc}" data-field="baseAc"></label>
        <label>XP<input type="number" min="0" value="${pg.xp}" data-field="xp"></label>
      </div>
      <div class="stat-grid">
        ${ABILITIES.map((ability) => `
          <label>${ABILITY_LABELS[ability]}
            <input type="number" min="1" max="30" value="${pg.stats[ability]}"
                   data-field="stats.${ability}">
            <span class="mod">${formatMod(pg.stats[ability])}</span>
          </label>`).join('')}
      </div>
    </article>`;
  }).join('');
}

$('#add-pg-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('#new-pg-name');
  const name = input.value.trim();
  if (!name) return;
  const pg = sanitizePg({
    id: newId('pg'), name, level: 1, hpBase: 10, currentHp: 10, active: true,
  });
  state.party.push(pg);
  input.value = '';
  log(`Creato nuovo PG: ${pg.name}`);
  persist();
  renderParty();
  renderCombat();
});

els.partyList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const card = button.closest('[data-pg]');
  const pg = state.party.find((p) => p.id === card.dataset.pg);
  if (!pg) return;

  if (button.dataset.action === 'toggle-active') {
    pg.active = !pg.active;
    if (!pg.active) {
      const combatant = state.combatants
        .find((c) => c.kind === 'player' && c.refId === pg.id);
      if (combatant) removeCombatant(combatant.instanceId);
    }
    log(`PG ${pg.active ? 'attivato' : 'disattivato'}: ${pg.name}`);
  } else if (button.dataset.action === 'delete-pg') {
    if (!confirm(`Eliminare il personaggio ${pg.name}?`)) return;
    const combatant = state.combatants
      .find((c) => c.kind === 'player' && c.refId === pg.id);
    if (combatant) removeCombatant(combatant.instanceId);
    state.party = state.party.filter((p) => p.id !== pg.id);
    log(`Rimosso PG: ${pg.name}`);
  }
  persist();
  renderParty();
  renderCombat();
});

els.partyList.addEventListener('change', (event) => {
  const input = event.target.closest('[data-field]');
  if (!input) return;
  const card = input.closest('[data-pg]');
  const index = state.party.findIndex((p) => p.id === card.dataset.pg);
  if (index === -1) return;
  const draft = structuredClone(state.party[index]);
  const [parent, child] = input.dataset.field.split('.');
  if (child) draft[parent][child] = input.value;
  else draft[parent] = input.value;
  const pg = sanitizePg(draft);
  pg.active = state.party[index].active;
  state.party[index] = pg;
  syncCombatantWithPg(pg);
  persist();
  renderParty();
  renderCombat();
});

/* ---------------- Avvio ---------------- */

async function init() {
  renderParty();
  renderCombat();
  try {
    const loaded = await loadDatabase();
    database = loaded;
    if (loaded.failures.length) {
      showNotice(`Alcuni database non sono stati caricati: ${loaded.failures.join(', ')}`);
    }
  } catch (error) {
    console.error('Errore di caricamento database', error);
    showNotice('Impossibile caricare i database. Controlla la connessione e ricarica.');
  }
  renderSearch();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.error('Registrazione service worker fallita', error);
    });
  });
}

init();
