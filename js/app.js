// Tavolo Arcano — interfaccia unica Master + Personaggio (D&D 5e).
// Regole in core/rules.js, stato/profili/migrazioni in core/state.js,
// database in core/data.js. Rendering con eventi delegati.

import {
  ABILITIES, ABILITY_LABELS, ABILITY_NAMES, CLASSES, CONDITIONS,
  abilityMod, armorClass, clamp, concentrationDc, durationRounds,
  DIFFICULTIES, evaluateEncounter, formatCr, suggestEncounters, listDefinitions, maxCantrips, maxHp,
  knowsSpells, maxKnown, maxPrepared, primaryAbility, proficiencyBonus, resourceDefinitions,
  rollDiceExpression, rollInitiative, rollMonsterHp, slotMaximums, spellAttackBonus,
  spellSaveDc, splitXp, xpForCr,
} from './core/rules.js';
import {
  THEMES, TEXT_SCALES, applyGrimorioImport, defaultCampaign, defaultCharacter,
  exportState, importState,
  loadState, newId, sanitizeCharacter, sanitizeCombatant, sanitizeState, saveState,
} from './core/state.js';
import {
  SCHOOL_ICONS, loadDatabase, parseRichBlocks, searchMonsters, searchReference, searchSpells,
} from './core/data.js';
import { downloadCopy, findCopy, prepareDrive, signIn, uploadCopy } from './core/drive.js';

let state = loadState();
let monsters = [];
let spells = [];
let monstersById = new Map();
let spellsById = new Map();
let magicItems = [];
let conditionsRef = [];

const ui = {
  tab: state.mode === 'character' ? 'cast' : 'search',
  suggestDifficulty: 'Medio', suggestType: 'all', suggestions: null,
  castFilter: 'all',
  masterQuery: '', masterKind: 'monsters', monsterType: 'all', maxCr: '',
  spellFilters: {
    query: '', levels: [], className: 'all', school: 'all',
    onlyPrepared: false, onlyFavorites: false,
    onlyRitual: false, onlyConcentration: false,
  },
};

const $ = (selector) => document.querySelector(selector);
const els = {
  view: $('#view'), notice: $('#notice'),
  quickStats: $('#quick-stats'), slotTracker: $('#slot-tracker'),
  concentration: $('#concentration-banner'), tabNav: $('#tab-nav'),
  profileSelect: $('#profile-select'), profileLabel: $('#profile-label'),
  detailDialog: $('#detail-dialog'), detailContent: $('#detail-content'),
  castDialog: $('#cast-dialog'), castContent: $('#cast-content'),
  settingsDialog: $('#settings-dialog'), settingsContent: $('#settings-content'),
  toast: $('#toast'),
};

const campaign = () => state.campaigns.find((c) => c.id === state.activeCampaignId)
  ?? state.campaigns[0];
const character = () => state.characters.find((c) => c.id === state.activeCharacterId)
  ?? state.characters[0];
const partyCharacters = () => campaign().partyIds
  .map((id) => state.characters.find((c) => c.id === id)).filter(Boolean);

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
const cssEscape = (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
let saveFailureNotified = false;
function persist() {
  dropStaleUndo();
  if (saveState(state)) { saveFailureNotified = false; return; }
  if (!saveFailureNotified) {
    saveFailureNotified = true;
    toast('⚠️ Salvataggio non riuscito: memoria del telefono piena o bloccata. Esporta un backup.', true, 8000);
  }
}

/* ---------------- Annulla (un passo) ---------------- */

let undo = null; // { before, after, bar, timer }
const fingerprint = () => JSON.stringify({ ...state, mode: '' });

function clearUndo() {
  if (!undo) return;
  clearTimeout(undo.timer);
  undo.bar.remove();
  undo = null;
}

// Se dopo l'azione si cambia altro, annullare perderebbe anche quello.
function dropStaleUndo() {
  if (undo && fingerprint() !== undo.after) clearUndo();
}

function withUndo(label, change) {
  const before = JSON.stringify(state);
  const beforePrint = fingerprint();
  clearUndo();
  change();
  if (fingerprint() === beforePrint) return;
  const bar = document.createElement('div');
  bar.className = 'undo-bar';
  bar.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = label;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn btn-small';
  button.textContent = '↩️ Annulla';
  button.addEventListener('click', () => {
    clearUndo();
    state = sanitizeState(JSON.parse(before));
    persist(); renderAll();
    if (els.settingsDialog.open) renderSettings();
    toast('Annullato');
  });
  bar.append(text, button);
  // Con una finestra modale aperta la barra deve stare al suo interno.
  (document.querySelector('dialog[open]') ?? document.body).append(bar);
  undo = { before, after: fingerprint(), bar, timer: setTimeout(clearUndo, 10000) };
}

/* ---------------- Condividi ---------------- */

async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

function encounterText() {
  const c = campaign();
  const evaluation = evaluateEncounter(
    encounterMonsters(), partyCharacters().map((p) => p.level));
  const rows = Object.entries(c.encounter)
    .map(([id, qty]) => ({ monster: monstersById.get(id), qty }))
    .filter((row) => row.monster)
    .map(({ monster, qty }) => `${qty}× ${monster.name} (GS ${formatCr(monster.cr)})`);
  return [`🧩 Incontro — ${c.name}`, ...rows,
    `Difficoltà: ${evaluation.difficulty} · XP aggiustati: ${evaluation.adjustedXp}`].join('\n');
}

// Solo ordine e nomi: i PF dei mostri restano al Master.
function initiativeText() {
  const c = campaign();
  return [`⚔️ Iniziativa — round ${c.round}`,
    ...c.combatants.map((x, i) =>
      `${i === c.turnIndex ? '▶️' : `${i + 1}.`} ${x.name} (${x.initiative})`)].join('\n');
}

// Parole secondo la classe; i trucchetti si conoscono per tutti.
function spellWords(c, spell) {
  return knowsSpells(c) || spell?.livello === 0
    ? { many: 'conosciuti', title: 'Conosciuti', on: '⭐ Conosciuto', off: '☆ Impara' }
    : { many: 'preparati', title: 'Preparati', on: '⭐ Preparato', off: '☆ Prepara' };
}
const spellLimit = (c) => (knowsSpells(c) ? maxKnown(c) : maxPrepared(c));

function characterText() {
  const c = character();
  const prepared = c.preparedSpells.map((id) => spellsById.get(id)?.nome).filter(Boolean);
  return [`🧙 ${c.name} — ${c.class} liv. ${c.level}${c.race ? ` · ${c.race}` : ''}`,
    `PF ${c.currentHp}/${maxHp(c)} · CA ${armorClass(c)} · XP ${c.xp}`,
    ABILITIES.map((a) => `${ABILITY_LABELS[a]} ${c.stats[a]}`).join(' · '),
    ...(prepared.length ? [`${spellWords(c).title}: ${prepared.join(', ')}`] : [])].join('\n');
}

let toastTimer;
function toast(message, isError = false, duration = 3000) {
  els.toast.textContent = message;
  els.toast.className = `toast${isError ? ' error' : ''}`;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, duration);
}

// Testo con dadi cliccabili: "2d6+3", "8d6", "d100"/"d20" da soli
// (tira 1d100/1d20: le tabelle degli oggetti magici li citano così),
// "+5 a colpire" (tira 1d20+5).
function richText(value) {
  return esc(value)
    .replace(/(\d+)d(\d+)(\s*[+-]\s*\d+)?|\bd(100|20|12|10|8|6|4|3)\b/gi,
      (match, count, sides, modifier, bareSides) => {
        const expr = bareSides
          ? `1d${bareSides}`
          : `${count}d${sides}${(modifier ?? '').replace(/\s/g, '')}`;
        return `<button type="button" class="dice-roll" data-action="roll-dice" data-expr="${expr}" title="Tira ${expr}">🎲 ${match}</button>`;
      })
    .replace(/([+-]\d+)(?=\s+(?:a colpire|al tiro per colpire))/g, (match) =>
      `<button type="button" class="dice-roll" data-action="roll-dice" data-expr="1d20${match}" title="Tira per colpire">🎲 ${match}</button>`);
}

// Descrizione lunga a blocchi: paragrafi, elenchi e tabelle vere
// (oggetti magici e condizioni SRD), con dadi cliccabili ovunque.
function richBlocks(value) {
  return parseRichBlocks(value).map((block) => {
    if (block.type === 'ul') {
      return `<ul class="description-list">${block.items
        .map((item) => `<li>${richText(item)}</li>`).join('')}</ul>`;
    }
    if (block.type === 'table') {
      const head = block.head.map((cell) => `<th>${richText(cell)}</th>`).join('');
      const rows = block.rows.map((row) =>
        `<tr>${row.map((cell) => `<td>${richText(cell)}</td>`).join('')}</tr>`).join('');
      return `<div class="table-wrap"><table class="description-table">
        <thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    return `<p class="description">${richText(block.text)}</p>`;
  }).join('');
}
function showNotice(text) {
  els.notice.textContent = text;
  els.notice.hidden = false;
}
function logEvent(text) {
  campaign().log = [text, ...campaign().log].slice(0, 50);
}
// Unico punto che chiude la concentrazione di un PG: banner, riposo,
// danno e rimozione effetto devono restare sincronizzati.
function endConcentration(charId) {
  delete state.concentration[charId];
  for (const camp of state.campaigns) {
    for (const combatant of camp.combatants) {
      if (combatant.kind === 'pg' && combatant.refId === charId) {
        combatant.effects = combatant.effects.filter((e) => !e.concentration);
      }
    }
  }
}

/* ---------------- Tema, intestazione, navigazione ---------------- */

const THEME_LABELS = {
  steampunk: '⚙️ Steampunk', bosco: '🌲 Bosco', drago: '🩸 Drago',
  ghiaccio: '❄️ Ghiaccio', pergamena: '📜 Pergamena',
};
function applyTheme() {
  if (state.theme === 'steampunk') document.body.removeAttribute('data-theme');
  else document.body.dataset.theme = state.theme;
  // Tutte le misure del testo sono relative: basta scalare la radice.
  document.documentElement.style.fontSize = `${Math.round(state.textScale * 100)}%`;
}

/* ---------------- Schermo acceso e tasto Indietro ---------------- */

// Acceso in Combat e in modalità Personaggio, se non disattivato.
let wakeLock = null; let wakePending = false;
async function keepScreenOn() {
  if (!navigator.wakeLock || wakePending) return;
  wakePending = true;
  try {
    const wanted = state.keepAwake && document.visibilityState === 'visible'
      && (state.mode === 'character' || ui.tab === 'combat');
    if (wanted) {
      if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock.request('screen');
    } else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; /* batteria scarica o permesso negato */ }
  wakePending = false;
}
document.addEventListener('visibilitychange', keepScreenOn);
// Il browser può rifiutare senza un tocco: si riprova al primo.
document.addEventListener('pointerup', keepScreenOn);

// Ogni cambio di scheda entra nella cronologia: Indietro torna lì.
function trackScreen() {
  const screen = { mode: state.mode, tab: ui.tab };
  if (!history.state?.tab) history.replaceState(screen, '');
  else if (history.state.tab !== screen.tab || history.state.mode !== screen.mode) {
    history.pushState(screen, '');
  }
}
window.addEventListener('popstate', (event) => {
  const open = [...document.querySelectorAll('dialog[open]')];
  if (open.length) {
    // Indietro con una finestra aperta: chiude solo quella.
    open.forEach((dialog) => dialog.close());
    history.pushState({ mode: state.mode, tab: ui.tab }, '');
    return;
  }
  const { mode, tab } = event.state ?? {};
  if (!TABS[mode]?.some(([key]) => key === tab)) return;
  state.mode = mode;
  ui.tab = tab;
  persist();
  renderAll();
});

const TABS = {
  master: [
    ['search', '🔍 Cerca'], ['encounter', '🧩 Incontro'],
    ['combat', '⚔️ Combat'], ['party', '🛡️ Gruppo'],
  ],
  character: [
    ['cast', '⚔️ Lancio'], ['archive', '📚 Archivio'],
    ['slots', '📊 Slot'], ['sheet', '🧙 Scheda'],
  ],
};

function renderHeader() {
  document.querySelectorAll('[data-mode]').forEach((button) => {
    button.classList.toggle('active', button.dataset.mode === state.mode);
  });
  const isMaster = state.mode === 'master';
  els.profileLabel.textContent = isMaster ? 'Campagna' : 'Personaggio';
  const profiles = isMaster ? state.campaigns : state.characters;
  const activeId = isMaster ? state.activeCampaignId : state.activeCharacterId;
  els.profileSelect.innerHTML = profiles.map((p) =>
    `<option value="${esc(p.id)}" ${p.id === activeId ? 'selected' : ''}>${esc(p.name)}</option>`).join('');

  if (isMaster) {
    const c = campaign();
    els.quickStats.textContent = `⭐ ${c.xpPool} XP`;
    els.slotTracker.innerHTML = '';
    els.concentration.hidden = true;
  } else {
    const c = character();
    els.quickStats.textContent = `CD ${spellSaveDc(c)} · ATK ${signed(spellAttackBonus(c))}`;
    const maximums = slotMaximums(c);
    els.slotTracker.innerHTML = Array.from({ length: 9 }, (_, i) => i + 1)
      .filter((level) => maximums[level] > 0)
      .map((level) => {
        const available = maximums[level] - c.slotsUsed[level];
        const orbs = Array.from({ length: maximums[level] }, (_, i) =>
          `<span class="orb ${i < available ? 'charged' : ''}"></span>`).join('');
        return `<span class="slot-row"><span>Liv. ${level}</span>${orbs}</span>`;
      }).join('');
    const concentrationSpell = spellsById.get(state.concentration[c.id]);
    els.concentration.hidden = !concentrationSpell;
    if (concentrationSpell) {
      els.concentration.innerHTML = `
        <span>🎯 Concentrazione: <b>${esc(concentrationSpell.nome)}</b></span>
        <button type="button" class="btn btn-small btn-ghost"
                data-action="end-concentration">Termina</button>`;
    }
  }
  els.tabNav.innerHTML = TABS[state.mode].map(([tab, label]) =>
    `<button type="button" data-tab="${tab}" class="${ui.tab === tab ? 'active' : ''}">${label}</button>`).join('');
}

function switchMode(mode) {
  state.mode = mode;
  ui.tab = mode === 'master' ? 'search' : 'cast';
  persist();
  renderAll();
}
document.querySelector('.mode-toggle').addEventListener('click', (event) => {
  const button = event.target.closest('[data-mode]');
  if (button) switchMode(button.dataset.mode);
});
els.profileSelect.addEventListener('change', () => {
  if (state.mode === 'master') state.activeCampaignId = els.profileSelect.value;
  else state.activeCharacterId = els.profileSelect.value;
  persist();
  renderAll();
});
els.tabNav.addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  ui.tab = button.dataset.tab;
  renderAll();
});
els.concentration.addEventListener('click', (event) => {
  if (!event.target.closest('[data-action="end-concentration"]')) return;
  endConcentration(character().id);
  persist();
  renderHeader();
  toast('Concentrazione terminata');
});

function renderAll() {
  applyTheme();
  renderHeader();
  const renderers = {
    search: renderSearch, encounter: renderEncounter,
    combat: renderCombat, party: renderParty,
    cast: renderCast, archive: renderArchive,
    slots: renderSlots, sheet: renderSheet,
  };
  els.view.innerHTML = renderers[ui.tab]();
  if (ui.tab === 'search') renderSearchResults();
  if (ui.tab === 'archive') renderArchiveResults();
  trackScreen();
  keepScreenOn();
}

/* ---------------- Master: ricerca ---------------- */

function spellCard(spell, contextCharacter) {
  const prepared = contextCharacter?.preparedSpells.includes(spell.id);
  const favorite = contextCharacter?.favoriteSpells.includes(spell.id);
  return `
  <article class="card">
    <div class="card-head">
      <h3>${SCHOOL_ICONS[spell.scuola] ?? '✨'} ${esc(spell.nome)}</h3>
      <span class="tag">${spell.livello === 0 ? 'Trucchetto' : `Liv. ${spell.livello}`}</span>
    </div>
    <p class="muted">${esc(spell.scuola)} · ${esc(spell.tempoLancio)} · ${esc(spell.gittata)}</p>
    <div class="meta">
      ${spell.concentrazione ? '<span>🎯 Concentrazione</span>' : ''}
      ${spell.rituale ? '<span>🕯️ Rituale</span>' : ''}
      <span>⏳ ${esc(spell.durata)}</span>
    </div>
    <div class="card-actions">
      <button type="button" class="btn btn-small" data-action="spell-detail" data-id="${esc(spell.id)}">Dettagli</button>
      ${contextCharacter ? `
      <button type="button" class="btn btn-small ${prepared ? 'btn-primary' : ''}"
              data-action="toggle-prepared" data-id="${esc(spell.id)}">${prepared ? spellWords(contextCharacter, spell).on : spellWords(contextCharacter, spell).off}</button>
      <button type="button" class="btn btn-small" data-action="toggle-favorite" data-id="${esc(spell.id)}">${favorite ? '❤️' : '🤍'}</button>
      <button type="button" class="btn btn-small btn-primary" data-action="cast-spell" data-id="${esc(spell.id)}">Lancia</button>` : ''}
    </div>
  </article>`;
}

function showReferenceDetail(record, kind) {
  if (!record) return;
  els.detailContent.innerHTML = `
    <h2>${kind === 'items' ? '✨' : '🎯'} ${esc(record.name)}</h2>
    ${record.name_en && record.name_en !== record.name ? `<p class="muted">${esc(record.name_en)}</p>` : ''}
    <p class="muted">${esc(record.category)}${record.rarity ? ` · ${esc(record.rarity)}` : ''}</p>
    ${richBlocks(record.desc)}`;
  openDialog(els.detailDialog);
}

const MASTER_KINDS = [['monsters', 'Mostri', '🐉'], ['conditions', 'Condizioni', '💫'],
  ['spells', 'Incantesimi', '🔮'], ['items', 'Oggetti', '💍']];
const RECENT_KEY = 'tavolo_arcano_recent';
const RECENT_ACTIONS = ['monster-detail', 'spell-detail', 'reference-detail',
  'encounter-add', 'combat-add-monster'];

// Comodità di questo dispositivo: non entra nel backup.
function recentIds() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) ?? {}; } catch { return {}; }
}
function noteRecent(kind, id) {
  const all = recentIds();
  all[kind] = [id, ...(all[kind] ?? []).filter((x) => x !== id)].slice(0, 5);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(all)); } catch { /* pieno */ }
}

function renderSearch() {
  const types = [...new Set(monsters.map((m) => m.type))].sort();
  return `
  <input id="master-query" class="search-box" type="search" value="${esc(ui.masterQuery)}"
         placeholder="Cerca…" aria-label="Cerca">
  <div class="chip-row kind-row" aria-label="Cosa cercare">
    ${MASTER_KINDS.map(([key, label, icon]) => `
      <button type="button" class="chip ${ui.masterKind === key ? 'active' : ''}"
              data-action="master-kind" data-key="${key}" aria-pressed="${ui.masterKind === key}"><span class="kind-icon" aria-hidden="true">${icon}</span><span>${label}</span></button>`).join('')}
  </div>
  ${ui.masterKind === 'monsters' ? `
  <div class="field-grid">
    <label>Tipo creatura
      <select id="monster-type">
        <option value="all">Tutti</option>
        ${types.map((type) => `<option value="${esc(type)}" ${ui.monsterType === type ? 'selected' : ''}>${esc(type)}</option>`).join('')}
      </select>
    </label>
    <label>GS massimo
      <select id="max-cr">
        <option value="">Nessuno</option>
        ${[0.25, 0.5, 1, 2, 3, 4, 5, 8, 10, 15, 20, 30].map((cr) =>
          `<option value="${cr}" ${ui.maxCr === String(cr) ? 'selected' : ''}>${formatCr(cr)}</option>`).join('')}
      </select>
    </label>
  </div>` : ''}
  <div id="search-results"></div>`;
}

function searchRow(action, id, title, sub, buttons = '', extra = '') {
  return `
  <div class="cast-row">
    <button type="button" class="cast-name" data-action="${action}" data-id="${esc(id)}" ${extra}>
      <b>${title}</b><span class="muted">${sub}</span>
    </button>${buttons}
  </div>`;
}

const SEARCH_ROWS = {
  monsters: (m) => searchRow('monster-detail', m.id, esc(m.name),
    `GS ${formatCr(m.cr)} · ${m.hp} PF · CA ${m.ac} · ${m.xp ?? xpForCr(m.cr)} XP · ${esc(m.type)}${m.spellcasting ? ' · 🔮' : ''}`,
    `<button type="button" class="btn btn-small btn-accent" data-action="combat-add-monster" data-id="${esc(m.id)}">+ Combat</button>
     <button type="button" class="btn btn-small" data-action="encounter-add" data-id="${esc(m.id)}">+ Incontro</button>`),
  spells: (s) => searchRow('spell-detail', s.id, esc(s.nome),
    `${s.livello === 0 ? 'Trucchetto' : `Liv. ${s.livello}`} · ${esc(s.scuola)} · ${esc(s.tempoLancio)}${s.concentrazione ? ' · 🎯' : ''}`),
  items: (r) => searchRow('reference-detail', r.id, esc(r.name),
    `${esc(r.category)}${r.rarity ? ` · ${esc(r.rarity)}` : ''}`, '', 'data-kind="items"'),
  conditions: (r) => searchRow('reference-detail', r.id, esc(r.name),
    esc(r.category), '', 'data-kind="conditions"'),
};

function renderSearchResults() {
  const container = $('#search-results');
  if (!container) return;
  const kind = ui.masterKind;
  const query = ui.masterQuery.trim();
  const all = { monsters, spells, items: magicItems, conditions: conditionsRef }[kind];
  let results;
  if (kind === 'monsters') {
    results = searchMonsters(monsters, {
      query, type: ui.monsterType,
      maxCr: ui.maxCr === '' ? null : Number(ui.maxCr),
    });
    if (!query) {
      results = [...results].sort((a, b) => a.cr - b.cr || a.name.localeCompare(b.name, 'it'));
    }
  } else if (kind === 'spells') {
    results = searchSpells(spells, {
      ...ui.spellFilters, query, levels: [],
      className: 'all', school: 'all', onlyPrepared: false,
      onlyFavorites: false, onlyRitual: false, onlyConcentration: false,
    }, character());
  } else {
    results = searchReference(all, query);
  }
  // Gli ultimi usati solo quando non si sta cercando né filtrando.
  const filtered = kind === 'monsters' && (ui.monsterType !== 'all' || ui.maxCr !== '');
  const recent = query || filtered ? []
    : (recentIds()[kind] ?? []).map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const [, label, icon] = MASTER_KINDS.find(([key]) => key === kind);
  container.innerHTML = `
    <button type="button" class="category-bar" data-action="scroll-top" aria-label="${label}: torna all’inizio">
      <span>${label} · ${results.length}</span><span class="kind-icon" aria-hidden="true">${icon}</span>
    </button>
    ${recent.length ? `
      <h2 class="search-title">Usati di recente</h2>
      ${recent.map(SEARCH_ROWS[kind]).join('')}
      <h2 class="search-title">Tutti</h2>` : ''}
    ${results.slice(0, 120).map(SEARCH_ROWS[kind]).join('')
      || '<p class="empty">Nessun risultato.</p>'}
    ${results.length > 120 ? '<p class="muted">Mostro i primi 120: restringi la ricerca.</p>' : ''}`;
}

/* ---------------- Master: costruttore di incontri ---------------- */

function encounterMonsters() {
  const list = [];
  for (const [monsterId, qty] of Object.entries(campaign().encounter)) {
    const monster = monstersById.get(monsterId);
    if (monster) for (let i = 0; i < qty; i += 1) list.push(monster);
  }
  return list;
}

function renderEncounter() {
  const c = campaign();
  const party = partyCharacters();
  const selected = Object.entries(c.encounter)
    .map(([id, qty]) => ({ monster: monstersById.get(id), qty }))
    .filter((row) => row.monster)
    .sort((a, b) => a.monster.cr - b.monster.cr);
  const evaluation = evaluateEncounter(
    encounterMonsters(), party.map((p) => p.level));
  return `
  <section class="panel">
    <h2>🧩 Costruttore di incontri</h2>
    <p class="muted">Aggiungi mostri da 🔍 Cerca. La difficoltà usa le soglie XP
      del gruppo (${party.length ? party.map((p) => `${esc(p.name)} liv. ${p.level}`).join(', ') : 'gruppo vuoto: aggiungi PG da 🛡️ Gruppo'}).</p>
    ${selected.length ? selected.map(({ monster, qty }) => `
      <div class="encounter-row">
        <div class="grow">
          <b>${esc(monster.name)}</b>
          <div class="muted">GS ${formatCr(monster.cr)} · ${monster.xp ?? xpForCr(monster.cr)} XP cad.</div>
        </div>
        <button type="button" class="btn btn-small" data-action="encounter-remove" data-id="${esc(monster.id)}">−</button>
        <span class="qty">×${qty}</span>
        <button type="button" class="btn btn-small" data-action="encounter-add" data-id="${esc(monster.id)}">+</button>
        <button type="button" class="btn btn-small" data-action="monster-detail" data-id="${esc(monster.id)}">Scheda</button>
      </div>`).join('')
      : '<p class="empty">Nessun mostro selezionato.</p>'}
    ${selected.length ? `
    <div class="meta">
      <span>XP grezzi: <b>${evaluation.rawXp}</b></span>
      <span>Moltiplicatore: <b>×${evaluation.multiplier}</b></span>
      <span>XP aggiustati: <b>${evaluation.adjustedXp}</b></span>
    </div>
    <p class="difficulty">Difficoltà: ${evaluation.difficulty}</p>
    <p class="muted">Soglie del gruppo — facile ${evaluation.thresholds[0]} ·
      medio ${evaluation.thresholds[1]} · difficile ${evaluation.thresholds[2]} ·
      mortale ${evaluation.thresholds[3]}</p>
    <div class="button-row">
      <button type="button" class="btn btn-primary" data-action="encounter-start">⚔️ Manda in combattimento</button>
      <button type="button" class="btn btn-ghost" data-action="encounter-clear">Svuota</button>
      <button type="button" class="btn btn-ghost" data-action="share-encounter">📤 Condividi</button>
      <button type="button" class="btn btn-ghost" data-action="encounter-save">💾 Salva</button>
    </div>` : ''}
  </section>
  ${suggestPanel(party)}
  ${savedPanel(c)}`;
}

const rowsText = (rows) => rows.filter((row) => row.monster)
  .map(({ monster, qty }) => `${qty}× ${esc(monster.name)} (GS ${formatCr(monster.cr)})`).join(' · ');

function suggestPanel(party) {
  const types = [...new Set(monsters.map((m) => m.type))].sort((a, b) => a.localeCompare(b, 'it'));
  const option = (value, label, selected) =>
    `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
  // Le proposte valgono solo per il gruppo con cui sono state calcolate.
  const found = ui.suggestions?.key === suggestKey(party) ? ui.suggestions.list : null;
  return `
  <section class="panel">
    <h2>✨ Suggerisci l'incontro</h2>
    ${party.length ? `
    <div class="filter-selects">
      <label>Difficoltà<select id="suggest-difficulty">
        ${DIFFICULTIES.map((d) => option(d, d, ui.suggestDifficulty)).join('')}</select></label>
      <label>Tipo di mostro<select id="suggest-type">
        ${option('all', 'Qualsiasi', ui.suggestType)}
        ${types.map((t) => option(t, t, ui.suggestType)).join('')}</select></label>
    </div>
    <button type="button" class="btn btn-primary" data-action="suggest-run">✨ Proponi 3 incontri</button>
    ${found && !found.length ? '<p class="empty">Nessuna combinazione: cambia tipo o difficoltà.</p>' : ''}
    ${(found ?? []).map((s, i) => `
      <div class="encounter-row">
        <div class="grow"><b>${rowsText(s.rows)}</b>
          <div class="muted">${s.evaluation.difficulty} · ${s.evaluation.adjustedXp} XP aggiustati</div></div>
        <button type="button" class="btn btn-small" data-action="suggest-use" data-id="${i}">Usa</button>
      </div>`).join('')}`
    : '<p class="muted">Aggiungi prima i PG da 🛡️ Gruppo.</p>'}
  </section>`;
}

const suggestKey = (party) => `${state.activeCampaignId}:${party.map((p) => p.level).join()}`;

function savedPanel(c) {
  if (!c.savedEncounters.length) return '';
  return `
  <section class="panel">
    <h2>💾 Incontri salvati</h2>
    ${c.savedEncounters.map((saved) => `
      <div class="encounter-row">
        <div class="grow"><b>${esc(saved.name)}</b>
          <div class="muted">${saved.date ? `${saved.date.split('-').reverse().join('/')} · ` : ''}${rowsText(
            Object.entries(saved.monsters).map(([id, qty]) => ({ monster: monstersById.get(id), qty })))}</div></div>
        <button type="button" class="btn btn-small" data-action="saved-load" data-id="${esc(saved.id)}">Richiama</button>
        <button type="button" class="btn btn-small btn-ghost" data-action="saved-delete" data-id="${esc(saved.id)}"
                aria-label="Elimina ${esc(saved.name)}">×</button>
      </div>`).join('')}
  </section>`;
}

function addMonsterToCombat(monster, nameSuffix = '') {
  const hp = rollMonsterHp(monster);
  const spellcasting = monster.spellcasting ? {
    dc: monster.spellcasting.dc ?? 10,
    attack: monster.spellcasting.attack ?? 0,
    slotsMax: Object.fromEntries(Array.from({ length: 9 }, (_, i) =>
      [i + 1, monster.spellcasting.slots?.[i + 1] ?? 0])),
    slotsUsed: {},
    spells: monster.spellcasting.spells ?? [],
  } : null;
  campaign().combatants.push(sanitizeCombatant({
    kind: 'monster', refId: monster.id,
    name: monster.name + nameSuffix,
    initiative: rollInitiative(monster.abilities.dex),
    dex: monster.abilities.dex, ac: monster.ac,
    maxHp: hp, currentHp: hp,
    xp: monster.xp ?? xpForCr(monster.cr), cr: monster.cr,
    spellcasting,
  }));
}

function sortCombatants() {
  const c = campaign();
  const currentId = c.combatants[c.turnIndex]?.id;
  c.combatants.sort((a, b) =>
    b.initiative - a.initiative || b.dex - a.dex
    || a.name.localeCompare(b.name, 'it'));
  const restored = c.combatants.findIndex((x) => x.id === currentId);
  if (restored >= 0) c.turnIndex = restored;
}
function removeCombatant(id) {
  const c = campaign();
  const currentId = c.combatants[c.turnIndex]?.id;
  const removedIndex = c.combatants.findIndex((x) => x.id === id);
  c.combatants = c.combatants.filter((x) => x.id !== id);
  if (!c.combatants.length) { c.turnIndex = 0; return; }
  const restored = c.combatants.findIndex((x) => x.id === currentId);
  // Se esce chi aveva il turno, il turno passa al successivo in elenco.
  c.turnIndex = restored >= 0 ? restored
    : clamp(removedIndex, 0, c.combatants.length - 1);
}

/* ---------------- Master: combattimento ---------------- */

function combatantCaster(combatant) {
  if (combatant.spellcasting) return 'enemy';
  if (combatant.kind === 'pg') {
    const linked = state.characters.find((c) => c.id === combatant.refId);
    if (linked?.preparedSpells.length) return 'pg';
  }
  return null;
}

function combatantCard(combatant, index) {
  const c = campaign();
  const hpPercent = Math.round((combatant.currentHp / combatant.maxHp) * 100);
  const caster = combatantCaster(combatant);
  return `
  <article class="card combatant ${index === c.turnIndex ? 'current' : ''} ${combatant.currentHp <= 0 ? 'down' : ''}">
    <div class="card-head">
      <h3>${combatant.kind === 'pg' ? '🛡️' : '👹'} ${esc(combatant.name)}</h3>
      <span class="initiative-badge">${combatant.initiative}</span>
    </div>
    <div class="meta">
      <span>❤️ ${combatant.currentHp}/${combatant.maxHp} PF</span>
      <span>🛡️ CA ${combatant.ac}</span>
      ${combatant.cr !== null && combatant.cr !== undefined ? `<span>GS ${formatCr(combatant.cr)}</span>` : ''}
      ${combatant.currentHp <= 0 ? '<span>💀 A terra</span>' : ''}
      ${index === c.turnIndex ? '<span>▶️ Turno attuale</span>' : ''}
    </div>
    <div class="hp-bar ${hpPercent <= 30 ? 'low' : ''}"><div style="width:${hpPercent}%"></div></div>
    ${combatant.conditions.length || combatant.effects.length ? `
    <div class="meta">
      ${combatant.conditions.map((condition, i) => `
        <span class="tag condition-tag"><button type="button" class="condition-name" data-action="condition-detail" data-name="${esc(condition.name)}" title="Descrizione">${esc(condition.name)}</button>${condition.roundsLeft !== null ? ` (${condition.roundsLeft} round)` : ''}
          <button type="button" data-action="condition-remove" data-id="${esc(combatant.id)}" data-index="${i}" aria-label="Rimuovi condizione">×</button></span>`).join('')}
      ${combatant.effects.map((effect, i) => `
        <span class="tag effect-tag">${effect.concentration ? '🎯' : '✨'} ${esc(effect.name)}${effect.roundsLeft !== null ? ` (${effect.roundsLeft} round)` : ''}
          <button type="button" data-action="effect-remove" data-id="${esc(combatant.id)}" data-index="${i}" aria-label="Rimuovi effetto">×</button></span>`).join('')}
    </div>` : ''}
    <div class="hp-controls">
      <button type="button" class="btn btn-small" data-action="combat-hp" data-id="${esc(combatant.id)}" data-delta="-1">−1</button>
      <button type="button" class="btn btn-small" data-action="combat-hp" data-id="${esc(combatant.id)}" data-delta="-5">−5</button>
      <button type="button" class="btn btn-small" data-action="combat-hp" data-id="${esc(combatant.id)}" data-delta="-10">−10</button>
      <button type="button" class="btn btn-small" data-action="combat-hp" data-id="${esc(combatant.id)}" data-delta="5">+5</button>
      <input type="number" min="0" placeholder="Danno/cura" id="hp-amount-${esc(combatant.id)}" aria-label="Ammontare danno o cura">
      <button type="button" class="btn btn-small btn-danger" data-action="combat-hp-custom" data-id="${esc(combatant.id)}" data-sign="-1">Danno</button>
      <button type="button" class="btn btn-small" data-action="combat-hp-custom" data-id="${esc(combatant.id)}" data-sign="1">Cura</button>
    </div>
    <div class="card-actions">
      ${caster ? `<button type="button" class="btn btn-small btn-primary" data-action="combat-cast" data-id="${esc(combatant.id)}">🔮 Lancia</button>` : ''}
      ${combatant.kind === 'monster' ? `<button type="button" class="btn btn-small" data-action="monster-detail" data-id="${esc(combatant.refId)}">Scheda</button>` : ''}
      ${combatant.kind === 'monster' && combatant.currentHp <= 0 && combatant.xp > 0
        ? `<button type="button" class="btn btn-small btn-primary" data-action="claim-xp" data-id="${esc(combatant.id)}">⭐ Riscuoti ${combatant.xp} XP</button>` : ''}
      <label class="inline-label">Iniz.
        <input type="number" value="${combatant.initiative}" class="small-input"
               data-initiative="${esc(combatant.id)}" aria-label="Iniziativa">
      </label>
      <button type="button" class="btn btn-small btn-ghost" data-action="combat-remove" data-id="${esc(combatant.id)}">Rimuovi</button>
    </div>
    <div class="field-grid condition-grid">
      <label>Condizione
        <select id="condition-${esc(combatant.id)}">
          ${CONDITIONS.map((name) => `<option>${name}</option>`).join('')}
        </select>
      </label>
      <label>Round (vuoto = finché non la togli)
        <input type="number" min="1" id="condition-rounds-${esc(combatant.id)}">
      </label>
      <button type="button" class="btn btn-small" data-action="condition-add" data-id="${esc(combatant.id)}">Applica</button>
    </div>
  </article>`;
}

function renderCombat() {
  const c = campaign();
  const party = partyCharacters();
  return `
  <section class="panel">
    <h2>⚔️ Combattimento — round ${c.round}</h2>
    <div class="button-row">
      <button type="button" class="btn btn-primary" data-action="next-turn" ${c.combatants.length ? '' : 'disabled'}>▶️ Prossimo turno</button>
      <button type="button" class="btn" data-action="roll-initiative" ${c.combatants.length ? '' : 'disabled'}>🎲 Iniziativa a tutti</button>
      <button type="button" class="btn" data-action="combat-add-party">🛡️ Aggiungi gruppo</button>
      <button type="button" class="btn btn-ghost" data-action="combat-reset">🧹 Via i mostri</button>
      <button type="button" class="btn btn-ghost" data-action="share-initiative" ${c.combatants.length ? '' : 'disabled'}>📤 Condividi ordine</button>
    </div>
    <p class="muted">Bottino XP da assegnare: <b>${c.xpPool}</b></p>
    ${c.xpPool > 0 && party.length ? `
    <div>
      ${party.map((p) => `
        <label class="check-row">
          <input type="checkbox" class="xp-recipient" value="${esc(p.id)}" checked>
          ${esc(p.name)} (liv. ${p.level}, ${p.xp} XP)
        </label>`).join('')}
      <button type="button" class="btn btn-primary" data-action="assign-xp">Assegna XP in parti uguali</button>
    </div>` : ''}
  </section>
  ${c.combatants.length
    ? c.combatants.map(combatantCard).join('')
    : '<p class="empty">Nessun combattente. Aggiungi il gruppo o manda un incontro da 🧩 Incontro.</p>'}
  ${c.log.length ? `
  <section class="panel">
    <h2>📜 Diario</h2>
    <ul class="log-list">${c.log.map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul>
  </section>` : ''}`;
}

function applyCombatHp(combatant, delta) {
  const before = combatant.currentHp;
  combatant.currentHp = clamp(before + delta, 0, combatant.maxHp);
  const actual = combatant.currentHp - before;
  if (combatant.kind === 'pg') {
    const linked = state.characters.find((c) => c.id === combatant.refId);
    if (linked) linked.currentHp = combatant.currentHp;
  }
  if (actual < 0) {
    const concentration = combatant.effects.find((e) => e.concentration);
    if (concentration && combatant.currentHp > 0) {
      const dc = concentrationDc(-actual);
      const kept = globalThis.confirm(
        `${combatant.name} subisce ${-actual} danni mentre si concentra su `
        + `${concentration.name}. Tiro salvezza Costituzione CD ${dc}: superato?`);
      if (!kept) {
        if (combatant.kind === 'pg') endConcentration(combatant.refId);
        else combatant.effects = combatant.effects.filter((e) => e !== concentration);
        logEvent(`${combatant.name} perde la concentrazione su ${concentration.name}`);
        toast('Concentrazione persa');
      }
    }
    if (concentration && combatant.currentHp <= 0) {
      if (combatant.kind === 'pg') endConcentration(combatant.refId);
      else combatant.effects = combatant.effects.filter((e) => !e.concentration);
    }
  }
  return actual;
}

function tickCombatant(combatant) {
  const expired = [];
  for (const list of [combatant.conditions, combatant.effects]) {
    for (const item of list) {
      if (item.roundsLeft !== null) item.roundsLeft -= 1;
    }
  }
  combatant.conditions = combatant.conditions.filter((item) => {
    if (item.roundsLeft !== null && item.roundsLeft <= 0) {
      expired.push(item.name); return false;
    }
    return true;
  });
  combatant.effects = combatant.effects.filter((item) => {
    if (item.roundsLeft !== null && item.roundsLeft <= 0) {
      expired.push(item.name);
      if (item.concentration && combatant.kind === 'pg') {
        delete state.concentration[combatant.refId];
      }
      return false;
    }
    return true;
  });
  return expired;
}

function nextTurn() {
  const c = campaign();
  if (!c.combatants.length) return;
  const anyoneStanding = c.combatants.some((x) => x.currentHp > 0);
  for (let steps = 0; steps < c.combatants.length; steps += 1) {
    c.turnIndex += 1;
    if (c.turnIndex >= c.combatants.length) {
      c.turnIndex = 0;
      c.round += 1;
    }
    if (!anyoneStanding || c.combatants[c.turnIndex].currentHp > 0) break;
  }
  const current = c.combatants[c.turnIndex];
  const expired = tickCombatant(current);
  if (expired.length) {
    logEvent(`Scade per ${current.name}: ${expired.join(', ')}`);
    toast(`Scaduto per ${current.name}: ${expired.join(', ')}`);
  }
}

/* ---------------- Master: gruppo ---------------- */

function renderParty() {
  const c = campaign();
  const party = partyCharacters();
  const others = state.characters.filter((p) => !c.partyIds.includes(p.id));
  return `
  <section class="panel">
    <h2>🛡️ Gruppo di ${esc(c.name)}</h2>
    <p class="muted">I PG del gruppo sono gli stessi personaggi della modalità
      🧙 Personaggio: PF e XP restano sincronizzati.</p>
    <div class="button-row">
      <button type="button" class="btn btn-primary" data-action="party-create">➕ Nuovo PG</button>
      ${others.length ? `
      <label>Aggiungi esistente
        <select id="party-add-select">
          ${others.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.class)} ${p.level})</option>`).join('')}
        </select>
      </label>
      <button type="button" class="btn" data-action="party-add-existing">Aggiungi</button>` : ''}
    </div>
  </section>
  ${party.length ? party.map((p) => `
  <article class="card">
    <div class="card-head">
      <h3>${esc(p.name)}</h3>
      <span class="tag">${esc(p.class)} · liv. ${p.level}</span>
    </div>
    <div class="meta">
      <span>❤️ ${p.currentHp}/${maxHp(p)} PF</span>
      <span>🛡️ CA ${armorClass(p)}</span>
      <span>⭐ ${p.xp} XP</span>
      ${p.preparedSpells.length ? `<span>🔮 ${p.preparedSpells.length} ${spellWords(p).many}</span>` : ''}
    </div>
    <div class="field-grid">
      <label>PF attuali
        <input type="number" min="0" max="${maxHp(p)}" value="${p.currentHp}" data-party-hp="${esc(p.id)}">
      </label>
      <label>Livello
        <input type="number" min="1" max="20" value="${p.level}" data-party-level="${esc(p.id)}">
      </label>
      <label>XP
        <input type="number" min="0" value="${p.xp}" data-party-xp="${esc(p.id)}">
      </label>
    </div>
    <div class="card-actions">
      <button type="button" class="btn btn-small btn-primary" data-action="open-character" data-id="${esc(p.id)}">🧙 Apri personaggio</button>
      <button type="button" class="btn btn-small btn-ghost" data-action="party-remove" data-id="${esc(p.id)}">Togli dal gruppo</button>
    </div>
  </article>`).join('')
  : '<p class="empty">Gruppo vuoto.</p>'}`;
}

/* ---------------- Personaggio: lancio e archivio ---------------- */

const CAST_FILTERS = [['all', 'Tutti'], ['action', 'Azione'],
  ['bonus', 'Bonus'], ['reaction', 'Reazione']];

function castKind(spell) {
  const time = spell.tempoLancio.toLowerCase();
  if (time.startsWith('azione bonus')) return 'bonus';
  if (time.startsWith('azione')) return 'action';
  return time.startsWith('reazione') ? 'reaction' : 'other';
}

function castRow(spell, c) {
  const favorite = c.favoriteSpells.includes(spell.id);
  return `
  <div class="cast-row">
    <button type="button" class="cast-name" data-action="spell-detail" data-id="${esc(spell.id)}">
      <b>${favorite ? '❤️ ' : ''}${esc(spell.nome)}</b>
      <span class="muted">${esc(spell.tempoLancio)} · ${esc(spell.gittata)}${spell.concentrazione ? ' · 🎯' : ''}${spell.rituale ? ' · 🕯️' : ''}</span>
    </button>
    <button type="button" class="btn btn-small btn-accent" data-action="cast-spell" data-id="${esc(spell.id)}">Lancia</button>
  </div>`;
}

// Solo ciò che serve al tavolo: la gestione dell'elenco sta in Archivio.
function renderCast() {
  const c = character();
  const maximums = slotMaximums(c);
  const known = c.preparedSpells.map((id) => spellsById.get(id)).filter(Boolean);
  const favorite = (s) => Number(c.favoriteSpells.includes(s.id));
  const shown = known
    .filter((s) => ui.castFilter === 'all' || castKind(s) === ui.castFilter)
    .sort((a, b) => a.livello - b.livello || favorite(b) - favorite(a)
      || a.nome.localeCompare(b.nome, 'it'));
  const byLevel = new Map();
  for (const spell of shown) {
    if (!byLevel.has(spell.livello)) byLevel.set(spell.livello, []);
    byLevel.get(spell.livello).push(spell);
  }
  const free = (level) => Math.max(0, maximums[level] - c.slotsUsed[level]);
  const cantrips = known.filter((s) => s.livello === 0).length;
  const group = ([level, list]) => {
    // Spento solo se non resta nessuno slot, nemmeno superiore.
    const spent = level > 0
      && !Object.keys(maximums).some((l) => Number(l) >= level && free(l) > 0);
    const count = level === 0 ? ''
      : maximums[level] ? `${free(level)}/${maximums[level]} slot` : 'nessuno slot';
    return `
    <section class="cast-group ${spent ? 'spent' : ''}">
      <h2 class="level-title">${level === 0 ? 'Trucchetti' : `Livello ${level}`}
        <span class="muted">${count}</span></h2>
      ${list.map((spell) => castRow(spell, c)).join('')}
    </section>`;
  };
  return `
  <p class="muted cast-summary">Trucchetti ${cantrips}/${maxCantrips(c)} ·
    ${spellWords(c).many} ${known.length - cantrips}${spellLimit(c) !== null ? `/${spellLimit(c)}` : ''}</p>
  ${resourceDefinitions(c).map((def) => `
    <div class="cast-resource">
      <span>${esc(def.label)}</span>
      <div class="stepper">
        <button type="button" class="btn btn-small" aria-label="Spendi ${esc(def.label)}" data-action="resource-delta" data-key="${esc(def.key)}" data-delta="-1">−</button>
        <b>${c.resources[def.key] ?? def.max}/${def.max}</b>
        <button type="button" class="btn btn-small" aria-label="Recupera ${esc(def.label)}" data-action="resource-delta" data-key="${esc(def.key)}" data-delta="1">+</button>
      </div>
    </div>`).join('')}
  <div class="chip-row" aria-label="Tempo di lancio">
    ${CAST_FILTERS.map(([key, label]) => `
      <button type="button" class="chip ${ui.castFilter === key ? 'active' : ''}"
              data-action="cast-filter" data-key="${key}" aria-pressed="${ui.castFilter === key}">${label}</button>`).join('')}
  </div>
  ${shown.length ? [...byLevel.entries()].map(group).join('')
    : `<p class="empty">${known.length ? 'Nessun incantesimo con questo tempo di lancio.'
      : `Nessun incantesimo ${knowsSpells(c) ? 'conosciuto' : 'preparato'}. Vai in 📚 Archivio e tocca ${spellWords(c).off}.`}</p>`}
  <div class="button-row">
    <button type="button" class="btn" data-action="short-rest">☕ Riposo breve</button>
    <button type="button" class="btn" data-action="long-rest">🌙 Riposo lungo</button>
  </div>`;
}

function renderArchive() {
  const f = ui.spellFilters;
  const schools = [...new Set(spells.map((s) => s.scuola))].sort();
  return `
  <section class="panel">
    <h2>📚 Archivio incantesimi</h2>
    <div class="field-grid">
      <label class="wide">Cerca
        <input id="archive-query" type="search" value="${esc(f.query)}"
               placeholder="Nome, scuola, descrizione…">
      </label>
      <label>Classe
        <select id="archive-class">
          <option value="all" ${f.className === 'all' ? 'selected' : ''}>Tutte</option>
          ${Object.keys(CLASSES).filter((name) => name !== 'Artificiere').map((name) =>
            `<option ${f.className === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
      </label>
      <label>Scuola
        <select id="archive-school">
          <option value="all" ${f.school === 'all' ? 'selected' : ''}>Tutte</option>
          ${schools.map((school) =>
            `<option ${f.school === school ? 'selected' : ''}>${esc(school)}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="chip-row" aria-label="Livelli">
      ${Array.from({ length: 10 }, (_, level) => `
        <button type="button" class="chip ${f.levels.includes(level) ? 'active' : ''}"
                data-action="filter-level" data-level="${level}" aria-pressed="${f.levels.includes(level)}">${level === 0 ? 'Trucch.' : level}</button>`).join('')}
    </div>
    <div class="chip-row">
      ${[['onlyPrepared', `⭐ ${spellWords(character()).title}`], ['onlyFavorites', '❤️ Preferiti'],
        ['onlyRitual', '🕯️ Rituali'], ['onlyConcentration', '🎯 Concentrazione']]
        .map(([key, label]) => `
        <button type="button" class="chip ${f[key] ? 'active' : ''}"
                data-action="filter-toggle" data-key="${key}" aria-pressed="${Boolean(f[key])}">${label}</button>`).join('')}
    </div>
  </section>
  <div id="archive-results"></div>`;
}

function renderArchiveResults() {
  const container = $('#archive-results');
  if (!container) return;
  const results = searchSpells(spells, ui.spellFilters, character());
  // Cercando un testo vale la pertinenza; altrimenti l'ordine scelto,
  // con un titolo a ogni gruppo.
  const searching = ui.spellFilters.query.trim() !== '';
  const sort = ui.spellSort ?? 'livello';
  const byName = (a, b) => a.nome.localeCompare(b.nome, 'it');
  const groupOf = {
    livello: (s) => (s.livello === 0 ? 'Trucchetti' : `Livello ${s.livello}`),
    nome: (s) => s.nome.charAt(0).toUpperCase(),
    scuola: (s) => s.scuola,
  }[sort];
  const ordered = searching ? results : [...results].sort({
    livello: (a, b) => a.livello - b.livello || byName(a, b),
    nome: byName,
    scuola: (a, b) => a.scuola.localeCompare(b.scuola, 'it') || a.livello - b.livello || byName(a, b),
  }[sort]);
  let last = null;
  const cards = ordered.map((spell) => {
    const group = searching ? null : groupOf(spell);
    const title = group === last ? '' : `<h2 class="level-title">${esc(group)}</h2>`;
    last = group;
    return title + spellCard(spell, character());
  }).join('');
  container.innerHTML = `
    <p class="muted">${results.length} incantesimi${searching ? ' · in ordine di pertinenza' : ''}</p>
    <div class="sort-bar" role="group" aria-label="Ordina l’elenco">
      ${[['livello', 'Livello'], ['nome', 'A–Z'], ['scuola', 'Scuola']].map(([key, label]) => `
      <button type="button" class="chip ${!searching && sort === key ? 'active' : ''}" data-action="spell-sort"
              data-key="${key}" aria-pressed="${!searching && sort === key}"${searching ? ' disabled' : ''}>${label}</button>`).join('')}
      <button type="button" class="chip" data-action="scroll-top" aria-label="Torna all’inizio">⬆️</button>
    </div>
    ${cards || '<p class="empty">Nessun incantesimo con questi filtri.</p>'}`;
}

/* ---------------- Personaggio: slot e risorse ---------------- */

function renderSlots() {
  const c = character();
  const maximums = slotMaximums(c);
  const prepared = c.preparedSpells.map((id) => spellsById.get(id)).filter(Boolean);
  const cantrips = prepared.filter((s) => s.livello === 0).length;
  return `
  <section class="panel">
    <h2>📊 Slot e risorse</h2>
    <div class="meta">
      <span>🎯 CD <b>${spellSaveDc(c)}</b></span>
      <span>🎲 ATK magico <b>${signed(spellAttackBonus(c))}</b></span>
      <span>⭐ Competenza <b>+${proficiencyBonus(c.level)}</b></span>
      <span>✨ Trucchetti <b>${cantrips}/${maxCantrips(c)}</b></span>
      ${spellLimit(c) !== null ? `<span>📖 ${spellWords(c).title} <b>${prepared.length - cantrips}/${spellLimit(c)}</b></span>` : ''}
    </div>
    <div class="button-row">
      <button type="button" class="btn" data-action="short-rest">☕ Riposo breve</button>
      <button type="button" class="btn btn-primary" data-action="long-rest">🌙 Riposo lungo</button>
    </div>
  </section>
  <section class="panel">
    <h2>Slot incantesimi</h2>
    ${Array.from({ length: 9 }, (_, i) => i + 1)
      .filter((level) => maximums[level] > 0)
      .map((level) => `
      <div class="slot-line">
        <span>Livello ${level}</span>
        <span class="orbs">
          ${Array.from({ length: maximums[level] }, (_, i) => `
            <button type="button" class="orb-button ${i < maximums[level] - c.slotsUsed[level] ? 'charged' : ''}"
                    data-action="slot-dot" data-level="${level}" data-index="${i}"
                    aria-label="Slot livello ${level} numero ${i + 1}"></button>`).join('')}
        </span>
        <span class="muted">${maximums[level] - c.slotsUsed[level]}/${maximums[level]}</span>
      </div>`).join('')
      || '<p class="empty">Nessuno slot a questo livello.</p>'}
    <p class="muted">Tocca un pallino per segnare gli slot usati o recuperati.</p>
  </section>
  <section class="panel">
    <h2>Risorse di classe</h2>
    ${resourceDefinitions(c).map((def) => `
      <div class="resource-line">
        <div>
          <b>${esc(def.label)}</b>
          <div class="muted">${def.recharge === 'short' ? 'Recupero: riposo breve' : 'Recupero: riposo lungo'}</div>
        </div>
        <div class="stepper">
          <button type="button" class="btn btn-small" data-action="resource-delta" data-key="${esc(def.key)}" data-delta="-1">−</button>
          <b>${c.resources[def.key] ?? def.max}/${def.max}</b>
          <button type="button" class="btn btn-small" data-action="resource-delta" data-key="${esc(def.key)}" data-delta="1">+</button>
        </div>
      </div>`).join('')
      || '<p class="empty">Nessuna risorsa di classe.</p>'}
  </section>`;
}

/* ---------------- Personaggio: scheda ---------------- */

function renderSheet() {
  const c = character();
  const lists = listDefinitions(c);
  return `
  <section class="panel">
    <h2>🧙 Scheda personaggio</h2>
    <div class="field-grid">
      <label class="wide">Nome <input id="sheet-name" value="${esc(c.name)}"></label>
      <label>Classe
        <select id="sheet-class">
          ${Object.keys(CLASSES).map((name) =>
            `<option ${c.class === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
      </label>
      <label>Livello <input id="sheet-level" type="number" min="1" max="20" value="${c.level}"></label>
      <label>Razza <input id="sheet-race" value="${esc(c.race)}"></label>
      <label>Allineamento <input id="sheet-alignment" value="${esc(c.alignment)}"></label>
      <label>PF base (senza Cos) <input id="sheet-hp-base" type="number" min="1" value="${c.hpBase}"></label>
      <label>PF attuali <input id="sheet-hp-current" type="number" min="0" value="${c.currentHp}"></label>
      <label>CA base (senza Des) <input id="sheet-ac-base" type="number" value="${c.baseAc}"></label>
      <label>XP <input id="sheet-xp" type="number" min="0" value="${c.xp}"></label>
    </div>
    <p class="muted">PF massimi <b>${maxHp(c)}</b> · CA <b>${armorClass(c)}</b> ·
      Iniziativa <b>${signed(abilityMod(c.stats.dex))}</b> ·
      caratteristica da incantatore <b>${ABILITY_NAMES[primaryAbility(c)]}</b></p>
    <div class="ability-grid">
      ${ABILITIES.map((ability) => `
      <label>${ABILITY_LABELS[ability]} (${signed(abilityMod(c.stats[ability]))})
        <input type="number" min="1" max="30" value="${c.stats[ability]}"
               data-sheet-ability="${ability}">
      </label>`).join('')}
    </div>
    <button type="button" class="btn btn-primary" data-action="sheet-save">Salva scheda</button>
    <button type="button" class="btn btn-ghost" data-action="share-character">📤 Condividi scheda</button>
  </section>

  <section class="panel">
    <h2>🎛️ Slot personalizzati</h2>
    <label class="check-row">
      <input type="checkbox" id="sheet-manual-mode" ${c.manualSlotMode ? 'checked' : ''}>
      Modalità manuale (ignora la tabella della classe)
    </label>
    <div class="field-grid">
      ${Array.from({ length: 9 }, (_, i) => i + 1).map((level) => `
      <label>${c.manualSlotMode ? 'Slot' : 'Bonus'} liv. ${level}
        <input type="number" min="0" max="10"
               value="${c.manualSlotMode ? c.manualSlots[level] : c.customSlotBonus[level]}"
               data-sheet-slots="${level}">
      </label>`).join('')}
      <label>Trucchetti bonus
        <input type="number" min="0" max="10" value="${c.bonusCantrips}" id="sheet-bonus-cantrips">
      </label>
    </div>
    <button type="button" class="btn" data-action="sheet-save">Applica</button>
  </section>

  ${lists.map((def) => `
  <section class="panel">
    <h2>${esc(def.label)}</h2>
    <div class="chip-row">
      ${(c.lists[def.key] ?? []).map((item, index) => `
        <span class="tag">${esc(item)}
          <button type="button" data-action="list-remove" data-key="${esc(def.key)}" data-index="${index}" aria-label="Rimuovi">×</button>
        </span>`).join('') || '<span class="muted">Niente ancora.</span>'}
    </div>
    <div class="inline-form">
      <input id="list-input-${esc(def.key)}" placeholder="Aggiungi…">
      <button type="button" class="btn" data-action="list-add" data-key="${esc(def.key)}">Aggiungi</button>
    </div>
  </section>`).join('')}

  <section class="panel">
    <h2>📝 Note</h2>
    <textarea id="sheet-notes" rows="5" placeholder="Note di campagna, oggetti, promesse…">${esc(c.notes)}</textarea>
    <button type="button" class="btn" data-action="sheet-save">Salva note</button>
  </section>`;
}

/* ---------------- Dettagli ---------------- */

function openDialog(dialog) {
  if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
  else dialog.setAttribute('open', '');
}
document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) dialog.close();
  });
});

function detailRow(label, value) {
  return value ? `<p><b>${label}:</b> ${esc(value)}</p>` : '';
}

function showMonsterDetail(monster) {
  if (!monster) return;
  const abilities = ABILITIES.map((ability) =>
    `<span class="ability-box">${ABILITY_LABELS[ability]}<b>${monster.abilities[ability]}</b>${signed(abilityMod(monster.abilities[ability]))}</span>`).join('');
  const list = (title, items) => items?.length ? `
    <h3>${title}</h3>
    <div class="action-list">
      ${items.map((item) => `<p><b>${esc(item.name)}.</b> ${richText(item.desc)}</p>`).join('')}
    </div>` : '';
  els.detailContent.innerHTML = `
    <h2>${esc(monster.name)}</h2>${monster.name_en && monster.name_en !== monster.name ? `<p class="muted">${esc(monster.name_en)}</p>` : ''}
    <p class="muted">${esc(monster.size)} ${esc(monster.type)}${monster.subtype ? ` (${esc(monster.subtype)})` : ''} · ${esc(monster.alignment)}</p>
    <div class="meta">
      <span>GS <b>${formatCr(monster.cr)}</b> (${monster.xp ?? xpForCr(monster.cr)} XP)</span>
      <span>❤️ ${monster.hp} PF (${richText(monster.hd)})</span>
      <span>🛡️ CA ${monster.ac}</span>
      <span>👣 ${esc(monster.speed)}</span>
    </div>
    <div class="ability-row">${abilities}</div>
    ${detailRow('Tiri salvezza', Object.entries(monster.saving_throws ?? {})
      .map(([ability, value]) => `${ABILITY_LABELS[ability] ?? ability} ${signed(value)}`).join(', '))}
    ${detailRow('Abilità', (monster.skills ?? []).join(', '))}
    ${detailRow('Vulnerabilità', (monster.damage_vulnerabilities ?? []).join(', '))}
    ${detailRow('Resistenze', (monster.damage_resistances ?? []).join(', '))}
    ${detailRow('Immunità danni', (monster.damage_immunities ?? []).join(', '))}
    ${detailRow('Immunità condizioni', (monster.condition_immunities ?? []).join(', '))}
    ${detailRow('Sensi', monster.senses)}
    ${detailRow('Lingue', Array.isArray(monster.languages)
      ? monster.languages.join(', ') : monster.languages)}
    ${monster.spellcasting ? `
      <h3>🔮 Incantesimi (CD ${monster.spellcasting.dc}, ATK ${signed(monster.spellcasting.attack)})</h3>
      <p>${monster.spellcasting.spells.map((s) =>
        `${esc(s.name)}${s.level ? ` (${s.level})` : ''}`).join(', ')}</p>` : ''}
    ${list('Tratti', monster.special_abilities)}
    ${list('Azioni', monster.actions)}
    ${list('Azioni leggendarie', monster.legendary_actions)}
    ${list('Reazioni', monster.reactions)}
    <div class="detail-actions">
      <button type="button" class="btn" data-action="encounter-add" data-id="${esc(monster.id)}">+ Incontro</button>
      <button type="button" class="btn btn-primary" data-action="combat-add-monster" data-id="${esc(monster.id)}">+ Combat</button>
    </div>`;
  openDialog(els.detailDialog);
}

function showSpellDetail(spell) {
  if (!spell) return;
  const c = character();
  const override = c.spellAbilityOverrides[spell.id];
  els.detailContent.innerHTML = `
    <h2>${SCHOOL_ICONS[spell.scuola] ?? '✨'} ${esc(spell.nome)}</h2>
    <p class="muted">${spell.livello === 0 ? 'Trucchetto' : `Livello ${spell.livello}`} · ${esc(spell.scuola)}</p>
    ${detailRow('Tempo di lancio', spell.tempoLancio)}
    ${detailRow('Gittata', spell.gittata)}
    ${detailRow('Componenti', spell.componenti)}
    ${detailRow('Durata', spell.durata)}
    ${detailRow('Classi', spell.lanciatori.join(', '))}
    ${spell.concentrazione ? '<p>🎯 Richiede concentrazione</p>' : ''}
    ${spell.rituale ? '<p>🕯️ Lanciabile come rituale</p>' : ''}
    ${richBlocks(spell.descrizione)}
    <label>Caratteristica per questo incantesimo
      <select id="spell-ability-override">
        <option value="">Predefinita (${ABILITY_NAMES[primaryAbility(c)]})</option>
        ${ABILITIES.map((ability) => `
          <option value="${ability}" ${override === ability ? 'selected' : ''}>${ABILITY_NAMES[ability]}</option>`).join('')}
      </select>
    </label>
    <div class="detail-actions">
      <button type="button" class="btn" data-action="toggle-prepared" data-id="${esc(spell.id)}">
        ${c.preparedSpells.includes(spell.id) ? spellWords(c, spell).on : spellWords(c, spell).off}</button>
      <button type="button" class="btn" data-action="toggle-favorite" data-id="${esc(spell.id)}">
        ${c.favoriteSpells.includes(spell.id) ? '❤️ Preferito' : '🤍 Preferito'}</button>
      <button type="button" class="btn btn-primary" data-action="cast-spell" data-id="${esc(spell.id)}">Lancia</button>
    </div>`;
  $('#spell-ability-override').addEventListener('change', (event) => {
    if (event.target.value) c.spellAbilityOverrides[spell.id] = event.target.value;
    else delete c.spellAbilityOverrides[spell.id];
    persist();
    toast('Caratteristica aggiornata');
  });
  openDialog(els.detailDialog);
}

/* ---------------- Lancio incantesimi ---------------- */

function addEffectToCombatant(combatant, spell, rounds) {
  if (!combatant || !rounds) return;
  if (spell.concentrazione) {
    combatant.effects = combatant.effects.filter((e) => !e.concentration);
  }
  combatant.effects.push({
    name: spell.nome, spellId: spell.id,
    roundsLeft: rounds, concentration: spell.concentrazione === true,
  });
}

function characterCombatant(charId) {
  return campaign().combatants.find(
    (x) => x.kind === 'pg' && x.refId === charId);
}

function performCharacterCast(spell, slotLevel, ritual = false) {
  const c = character();
  if (slotLevel > 0 && !ritual) c.slotsUsed[slotLevel] += 1;
  if (spell.concentrazione) {
    const previous = spellsById.get(state.concentration[c.id]);
    state.concentration[c.id] = spell.id;
    if (previous && previous.id !== spell.id) {
      toast(`Concentrazione spostata da ${previous.nome} a ${spell.nome}`);
    }
  }
  addEffectToCombatant(
    characterCombatant(c.id), spell, durationRounds(spell.durata));
  persist();
  renderAll();
  toast(ritual ? `${spell.nome} lanciato come rituale`
    : slotLevel ? `${spell.nome} lanciato con slot di livello ${slotLevel}`
      : `${spell.nome} lanciato`);
}

function openCastDialog(spell) {
  const c = character();
  const maximums = slotMaximums(c);
  const options = [];
  if (spell.livello === 0) {
    options.push('<button type="button" class="btn btn-primary" data-cast-slot="0">Lancia il trucchetto</button>');
  } else {
    for (let level = spell.livello; level <= 9; level += 1) {
      const available = maximums[level] - c.slotsUsed[level];
      if (maximums[level] > 0) {
        options.push(`
          <button type="button" class="btn ${available > 0 ? 'btn-primary' : ''}"
                  data-cast-slot="${level}" ${available <= 0 ? 'disabled' : ''}>
            Slot livello ${level} (${available}/${maximums[level]})${level > spell.livello ? ' · potenziato' : ''}
          </button>`);
      }
    }
    if (spell.rituale) {
      options.push('<button type="button" class="btn" data-cast-ritual="1">🕯️ Rituale, senza slot (+10 min)</button>');
    }
  }
  els.castContent.innerHTML = `
    <h2>🔮 ${esc(spell.nome)}</h2>
    <p class="muted">${spell.livello === 0 ? 'Trucchetto' : `Livello ${spell.livello}`} · ${esc(spell.tempoLancio)} · ${esc(spell.durata)}</p>
    ${spell.concentrazione ? '<p>🎯 Richiede concentrazione: sostituirà quella attuale.</p>' : ''}
    <div class="cast-options">${options.join('') || '<p class="empty">Nessuno slot disponibile.</p>'}</div>`;
  els.castContent.querySelectorAll('[data-cast-slot]').forEach((button) => {
    button.addEventListener('click', () => {
      els.castDialog.close();
      performCharacterCast(spell, Number(button.dataset.castSlot));
    });
  });
  els.castContent.querySelector('[data-cast-ritual]')
    ?.addEventListener('click', () => {
      els.castDialog.close();
      performCharacterCast(spell, 0, true);
    });
  openDialog(els.castDialog);
}

function openCombatCastDialog(combatant) {
  const linked = combatant.kind === 'pg'
    ? state.characters.find((c) => c.id === combatant.refId) : null;
  if (linked) {
    const prepared = linked.preparedSpells
      .map((id) => spellsById.get(id)).filter(Boolean)
      .sort((a, b) => a.livello - b.livello);
    els.castContent.innerHTML = `
      <h2>🔮 ${esc(combatant.name)} lancia…</h2>
      <p class="muted">Slot e ${spellWords(linked).many} di ${esc(linked.name)} (CD ${spellSaveDc(linked)}).</p>
      <div class="cast-options">
        ${prepared.map((spell) => `
          <button type="button" class="btn" data-combat-cast-spell="${esc(spell.id)}">
            ${esc(spell.nome)} · ${spell.livello === 0 ? 'trucchetto' : `liv. ${spell.livello}`}
          </button>`).join('') || '<p class="empty">Nessun incantesimo.</p>'}
      </div>`;
    els.castContent.querySelectorAll('[data-combat-cast-spell]').forEach((button) => {
      button.addEventListener('click', () => {
        const spell = spellsById.get(button.dataset.combatCastSpell);
        state.activeCharacterId = linked.id;
        openCastDialog(spell);
      });
    });
    openDialog(els.castDialog);
    return;
  }

  const casting = combatant.spellcasting;
  if (!casting) return;
  // Incantatori innati (demoni, celestiali, fate...): nessun slot, lanciano
  // senza consumarne; i limiti giornalieri restano nella scheda del mostro.
  const innate = !Object.values(casting.slotsMax).some((n) => n > 0);
  els.castContent.innerHTML = `
    <h2>🔮 ${esc(combatant.name)} lancia…</h2>
    <p class="muted">CD ${casting.dc} · ATK ${signed(casting.attack)} ·
      slot: ${Array.from({ length: 9 }, (_, i) => i + 1)
        .filter((level) => casting.slotsMax[level] > 0)
        .map((level) => `liv. ${level} ${casting.slotsMax[level] - casting.slotsUsed[level]}/${casting.slotsMax[level]}`)
        .join(' · ') || 'innato, senza slot'}</p>
    <div class="cast-options">
      ${casting.spells.map((entry, index) => `
        <button type="button" class="btn" data-enemy-cast="${index}">
          ${esc(entry.name)} · ${entry.level === 0 ? 'trucchetto' : `liv. ${entry.level}`}
        </button>`).join('')}
    </div>`;
  els.castContent.querySelectorAll('[data-enemy-cast]').forEach((button) => {
    button.addEventListener('click', () => {
      const entry = casting.spells[Number(button.dataset.enemyCast)];
      const spell = entry.spellId ? spellsById.get(entry.spellId) : null;
      if (entry.level > 0 && !innate) {
        const availableLevel = Array.from({ length: 10 - entry.level }, (_, i) => entry.level + i)
          .find((level) => casting.slotsUsed[level] < casting.slotsMax[level]);
        if (!availableLevel) {
          toast('Nessuno slot disponibile per questo incantesimo', true);
          return;
        }
        casting.slotsUsed[availableLevel] += 1;
      }
      if (spell) {
        addEffectToCombatant(combatant, spell, durationRounds(spell.durata));
      }
      logEvent(`${combatant.name} lancia ${entry.name}`);
      els.castDialog.close();
      persist();
      renderAll();
      toast(`${combatant.name} lancia ${entry.name}`);
    });
  });
  openDialog(els.castDialog);
}

function doRest(kind) {
  const c = character();
  if (kind === 'long') {
    c.slotsUsed = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [i + 1, 0]));
    endConcentration(c.id);
    for (const def of resourceDefinitions(c)) c.resources[def.key] = def.max;
    c.currentHp = maxHp(c);
    const combatant = characterCombatant(c.id);
    if (combatant) combatant.currentHp = combatant.maxHp;
    toast('🌙 Riposo lungo: slot, risorse e PF ripristinati');
  } else {
    if (CLASSES[c.class].type === 'warlock') {
      c.slotsUsed = Object.fromEntries(
        Array.from({ length: 9 }, (_, i) => [i + 1, 0]));
    }
    for (const def of resourceDefinitions(c)) {
      if (def.recharge === 'short') c.resources[def.key] = def.max;
    }
    toast('☕ Riposo breve completato');
  }
  persist();
  renderAll();
}

/* ---------------- Copia su Google Drive ---------------- */

// Per questo dispositivo: l'ultima copia vista e i dati di prima del carico.
const DRIVE_SEEN = 'tavolo_arcano_drive';
const BEFORE_LOAD = 'tavolo_arcano_prima_di_drive';
const readLocal = (key) => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const when = (iso) => new Date(iso).toLocaleString('it-IT',
  { dateStyle: 'short', timeStyle: 'short' });
let driveBusy = false;

async function driveRun(task) {
  if (driveBusy) return;
  driveBusy = true;
  try {
    await signIn();
    await task();
  } catch (error) {
    toast(`☁️ Non riuscito: ${error.message}`, true, 6000);
  }
  driveBusy = false;
}

function rememberCopy(copy) {
  try {
    localStorage.setItem(DRIVE_SEEN,
      JSON.stringify({ modifiedTime: copy.modifiedTime, at: new Date().toISOString() }));
  } catch { /* al prossimo salvataggio chiederà conferma */ }
}

const saveToDrive = () => driveRun(async () => {
  const copy = await findCopy();
  if (copy && readLocal(DRIVE_SEEN)?.modifiedTime !== copy.modifiedTime
    && !globalThis.confirm(`Su Drive c’è una copia del ${when(copy.modifiedTime)} `
      + 'che non viene da questo dispositivo, o che qui non hai mai caricato.\n\n'
      + 'Salvando la sostituisci. Continuare?')) return;
  rememberCopy(await uploadCopy(copy?.id, exportState(state)));
  toast('☁️ Salvato su Drive');
  if (els.settingsDialog.open) renderSettings();
});

const loadFromDrive = () => driveRun(async () => {
  const copy = await findCopy();
  if (!copy) { toast('Su Drive non c’è ancora nessuna copia', true); return; }
  const imported = importState(await downloadCopy(copy.id));
  if (!globalThis.confirm([
    `Copia del ${when(copy.modifiedTime)}`,
    `Campagne: ${imported.campaigns.map((c) => c.name).join(', ')}`,
    `Personaggi: ${imported.characters.map((c) => c.name).join(', ')}`,
    '', 'Sostituirà i dati di questo dispositivo. Continuare?',
  ].join('\n'))) return;
  try {
    localStorage.setItem(BEFORE_LOAD, exportState(state));
  } catch {
    throw new Error('memoria piena, impossibile conservare i dati attuali');
  }
  // Testo, schermo e modalità restano quelli di questo dispositivo.
  const { textScale, keepAwake, mode } = state;
  replaceState({ ...imported, textScale, keepAwake, mode });
  rememberCopy(copy);
  toast('☁️ Caricato da Drive');
});

function replaceState(next) {
  clearUndo();
  state = next;
  ui.suggestions = null;
  ui.tab = state.mode === 'character' ? 'cast' : 'search';
  persist();
  els.settingsDialog.close();
  renderAll();
}

function restoreBeforeLoad() {
  const saved = localStorage.getItem(BEFORE_LOAD);
  if (!saved || !globalThis.confirm(
    'Tornare ai dati che avevi prima dell’ultimo caricamento da Drive?')) return;
  replaceState(importState(saved));
  localStorage.removeItem(BEFORE_LOAD);
  localStorage.removeItem(DRIVE_SEEN);
  toast('Dati di prima ripristinati');
}

/* ---------------- Impostazioni, profili, backup ---------------- */

const SETTINGS_TABS = [['look', '🎨', 'Aspetto'], ['campaigns', '🗺️', 'Campagne'],
  ['characters', '🧙', 'Personaggi'], ['save', '💾', 'Salva']];
let settingsTab = 'look';

function renderSettings() {
  const panel = (id) => `<section ${settingsTab === id ? '' : 'hidden'}>`;
  els.settingsContent.innerHTML = `
    <h2>⚙️ Impostazioni</h2>
    <nav class="set-bar" aria-label="Sezioni delle impostazioni">
      ${SETTINGS_TABS.map(([id, icon, label]) => `
        <button type="button" data-settings-tab="${id}"
                ${settingsTab === id ? 'class="active" aria-current="true"' : ''}>
          <b aria-hidden="true">${icon}</b><span>${label}</span></button>`).join('')}
    </nav>

    ${panel('look')}
    <h3>Tema</h3>
    <div class="chip-row">
      ${THEMES.map((theme) => `
        <button type="button" class="chip ${state.theme === theme ? 'active' : ''}"
                data-settings-theme="${theme}">${THEME_LABELS[theme]}</button>`).join('')}
    </div>

    <h3>Grandezza del testo</h3>
    <div class="chip-row">
      <button type="button" class="chip" data-settings-text="-1" aria-label="Testo più piccolo"
              ${state.textScale === TEXT_SCALES[0] ? 'disabled' : ''}>A−</button>
      <span class="text-scale">${Math.round(state.textScale * 100)}%</span>
      <button type="button" class="chip" data-settings-text="1" aria-label="Testo più grande"
              ${state.textScale === TEXT_SCALES.at(-1) ? 'disabled' : ''}>A+</button>
    </div>

    <h3>Schermo</h3>
    <div class="chip-row">
      <button type="button" class="chip ${state.keepAwake ? 'active' : ''}"
              data-settings-awake aria-pressed="${state.keepAwake}">
        ${state.keepAwake ? '✅' : '⬜'} Sempre acceso in Combat e Personaggio</button>
    </div>

    </section>

    ${panel('campaigns')}
    <h3>Campagne</h3>
    ${state.campaigns.map((c) => `
      <div class="encounter-row">
        <div class="grow"><b>${esc(c.name)}</b>
          <div class="muted">${c.partyIds.length} PG nel gruppo</div></div>
        <button type="button" class="btn btn-small" data-settings-campaign="${esc(c.id)}">Apri</button>
        <button type="button" class="btn btn-small" data-settings-rename-campaign="${esc(c.id)}">Rinomina</button>
        ${state.campaigns.length > 1
          ? `<button type="button" class="btn btn-small btn-danger" data-settings-delete-campaign="${esc(c.id)}">Elimina</button>` : ''}
      </div>`).join('')}
    <button type="button" class="btn" data-settings-new-campaign>➕ Nuova campagna</button>

    </section>

    ${panel('characters')}
    <h3>Personaggi</h3>
    ${state.characters.map((c) => `
      <div class="encounter-row">
        <div class="grow"><b>${esc(c.name)}</b>
          <div class="muted">${esc(c.class)} · livello ${c.level}</div></div>
        <button type="button" class="btn btn-small" data-settings-character="${esc(c.id)}">Apri</button>
        ${state.characters.length > 1
          ? `<button type="button" class="btn btn-small btn-danger" data-settings-delete-character="${esc(c.id)}">Elimina</button>` : ''}
      </div>`).join('')}
    <button type="button" class="btn" data-settings-new-character>➕ Nuovo personaggio</button>

    </section>

    ${panel('save')}
    <h3>Google Drive</h3>
    <p class="muted">Una copia nel tuo Drive per passare da un dispositivo all’altro.
      Non si sincronizza da sola: salva quando finisci, carica prima di iniziare.</p>
    <div class="button-row">
      <button type="button" class="btn btn-primary" data-drive-save>☁️ Salva su Drive</button>
      <button type="button" class="btn" data-drive-load>⬇️ Carica da Drive</button>
    </div>
    ${readLocal(DRIVE_SEEN)?.at
      ? `<p class="muted">Ultimo scambio con Drive: ${when(readLocal(DRIVE_SEEN).at)}</p>` : ''}
    ${localStorage.getItem(BEFORE_LOAD)
      ? '<button type="button" class="btn btn-small" data-drive-restore>↩️ Torna ai dati di prima del caricamento</button>' : ''}

    <h3>Backup unico</h3>
    <p class="muted">Un solo file con campagne, personaggi, combattimenti e tema.
      L'importazione accetta anche i backup di DM Assistant e Grimorio.</p>
    <div class="button-row">
      <button type="button" class="btn btn-primary" data-settings-export>⬇️ Esporta</button>
      <label class="btn file-label">⬆️ Importa
        <input type="file" id="settings-import" accept="application/json" hidden>
      </label>
    </div>
    </section>

    <p class="muted">Tavolo Arcano v1.12.0 · © 2026 Antonio Zuccolo · Licenza GPL-3.0 ·
      Mostri, oggetti magici e condizioni: SRD 5.1 di Wizards of the Coast,
      CC BY 4.0. Incantesimi dal Grimorio dell'autore. App non ufficiale,
      senza affiliazione con Wizards of the Coast.</p>`;

  els.settingsContent.querySelectorAll('[data-settings-theme]').forEach((button) => {
    button.addEventListener('click', () => {
      state.theme = button.dataset.settingsTheme;
      persist();
      renderAll();
      renderSettings();
    });
  });
  const on = (selector, handler) => els.settingsContent
    .querySelectorAll(selector).forEach((button) => {
      button.addEventListener('click', () => handler(button));
    });
  on('[data-settings-text]', (button) => {
    const next = TEXT_SCALES.indexOf(state.textScale) + Number(button.dataset.settingsText);
    state.textScale = TEXT_SCALES[next] ?? state.textScale;
    persist(); applyTheme(); renderSettings();
  });
  on('[data-settings-tab]', (button) => {
    settingsTab = button.dataset.settingsTab;
    renderSettings();
    els.settingsDialog.scrollTop = 0;
  });
  on('[data-settings-awake]', () => {
    state.keepAwake = !state.keepAwake;
    persist(); keepScreenOn(); renderSettings();
  });
  on('[data-drive-save]', saveToDrive);
  on('[data-drive-load]', loadFromDrive);
  on('[data-drive-restore]', restoreBeforeLoad);
  on('[data-settings-campaign]', (button) => {
    state.activeCampaignId = button.dataset.settingsCampaign;
    els.settingsDialog.close();
    switchMode('master');
  });
  on('[data-settings-character]', (button) => {
    state.activeCharacterId = button.dataset.settingsCharacter;
    els.settingsDialog.close();
    switchMode('character');
  });
  on('[data-settings-rename-campaign]', (button) => {
    const target = state.campaigns.find((c) => c.id === button.dataset.settingsRenameCampaign);
    const name = globalThis.prompt('Nome della campagna', target.name);
    if (name?.trim()) {
      target.name = name.trim();
      persist(); renderAll(); renderSettings();
    }
  });
  on('[data-settings-delete-campaign]', (button) => {
    const target = state.campaigns.find((c) => c.id === button.dataset.settingsDeleteCampaign);
    if (!globalThis.confirm(`Eliminare la campagna “${target.name}”? I personaggi restano.`)) return;
    withUndo('Campagna eliminata', () => {
      state.campaigns = state.campaigns.filter((c) => c.id !== target.id);
      if (state.activeCampaignId === target.id) {
        state.activeCampaignId = state.campaigns[0].id;
      }
      persist(); renderAll(); renderSettings();
    });
  });
  on('[data-settings-delete-character]', (button) => {
    const target = state.characters.find((c) => c.id === button.dataset.settingsDeleteCharacter);
    if (!globalThis.confirm(`Eliminare il personaggio “${target.name}”?`)) return;
    withUndo('Personaggio eliminato', () => {
      state.characters = state.characters.filter((c) => c.id !== target.id);
      for (const c of state.campaigns) {
        c.partyIds = c.partyIds.filter((id) => id !== target.id);
        c.combatants = c.combatants.filter(
          (x) => !(x.kind === 'pg' && x.refId === target.id));
      }
      if (state.activeCharacterId === target.id) {
        state.activeCharacterId = state.characters[0].id;
      }
      persist(); renderAll(); renderSettings();
    });
  });
  on('[data-settings-new-campaign]', () => {
    const created = defaultCampaign({ name: `Campagna ${state.campaigns.length + 1}` });
    state.campaigns.push(created);
    state.activeCampaignId = created.id;
    persist();
    els.settingsDialog.close();
    switchMode('master');
    toast('Nuova campagna creata');
  });
  on('[data-settings-new-character]', () => {
    const created = defaultCharacter({ name: `Personaggio ${state.characters.length + 1}` });
    state.characters.push(created);
    state.activeCharacterId = created.id;
    persist();
    els.settingsDialog.close();
    switchMode('character');
    ui.tab = 'sheet';
    renderAll();
    toast('Nuovo personaggio creato');
  });
  on('[data-settings-export]', () => {
    const blob = new Blob([exportState(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tavolo-arcano-backup.json';
    link.click();
    URL.revokeObjectURL(url);
    toast('Backup esportato');
  });
  $('#settings-import').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const imported = importState(await file.text());
      const summary = [
        `Campagne: ${imported.campaigns.map((c) => c.name).join(', ') || 'nessuna'}`,
        `Personaggi: ${imported.characters.map((c) => c.name).join(', ') || 'nessuno'}`,
        '',
        `Sostituirà i dati attuali (${state.campaigns.length} campagne, ${state.characters.length} personaggi).`,
        'Continuare?',
      ].join('\n');
      if (!globalThis.confirm(summary)) {
        event.target.value = '';
        toast('Importazione annullata');
        return;
      }
      els.settingsDialog.close();
      withUndo('Backup importato', () => {
        state = imported;
        ui.tab = state.mode === 'character' ? 'cast' : 'search';
        persist();
        renderAll();
      });
    } catch (error) {
      toast(`Importazione fallita: ${error.message}`, true);
    }
  });
}
$('#settings-btn').addEventListener('click', () => {
  renderSettings();
  openDialog(els.settingsDialog);
  prepareDrive().catch(() => {}); // pronto prima del tocco
});

/* ---------------- Azioni ---------------- */

function saveSheet() {
  const c = character();
  const value = (selector) => $(selector)?.value;
  c.name = value('#sheet-name')?.trim() || c.name;
  c.class = value('#sheet-class') ?? c.class;
  c.level = clamp(Number(value('#sheet-level')) || c.level, 1, 20);
  c.race = value('#sheet-race') ?? c.race;
  c.alignment = value('#sheet-alignment') ?? c.alignment;
  c.hpBase = Math.max(1, Number(value('#sheet-hp-base')) || c.hpBase);
  c.baseAc = Number(value('#sheet-ac-base')) || 0;
  c.xp = Math.max(0, Number(value('#sheet-xp')) || 0);
  document.querySelectorAll('[data-sheet-ability]').forEach((input) => {
    c.stats[input.dataset.sheetAbility] = clamp(Number(input.value) || 10, 1, 30);
  });
  c.currentHp = clamp(Number(value('#sheet-hp-current')) || 0, 0, maxHp(c));
  c.manualSlotMode = $('#sheet-manual-mode')?.checked === true;
  document.querySelectorAll('[data-sheet-slots]').forEach((input) => {
    const target = c.manualSlotMode ? c.manualSlots : c.customSlotBonus;
    target[input.dataset.sheetSlots] = clamp(Number(input.value) || 0, 0, 10);
  });
  c.bonusCantrips = clamp(Number(value('#sheet-bonus-cantrips')) || 0, 0, 10);
  c.notes = value('#sheet-notes') ?? c.notes;
  Object.assign(c, sanitizeCharacter(c));
  const combatant = characterCombatant(c.id);
  if (combatant) {
    combatant.name = c.name;
    combatant.maxHp = maxHp(c);
    combatant.currentHp = c.currentHp;
    combatant.ac = armorClass(c);
  }
  persist();
  renderAll();
  toast('Scheda salvata');
}

const actions = {
  'monster-detail': (id) => showMonsterDetail(monstersById.get(id)),
  'spell-detail': (id) => showSpellDetail(spellsById.get(id)),
  'cast-spell': (id) => {
    els.detailDialog.close();
    openCastDialog(spellsById.get(id));
  },
  'toggle-prepared': (id) => {
    const c = character();
    c.preparedSpells = c.preparedSpells.includes(id)
      ? c.preparedSpells.filter((x) => x !== id) : [...c.preparedSpells, id];
    persist(); renderAll();
  },
  'toggle-favorite': (id) => {
    const c = character();
    c.favoriteSpells = c.favoriteSpells.includes(id)
      ? c.favoriteSpells.filter((x) => x !== id) : [...c.favoriteSpells, id];
    persist(); renderAll();
  },
  'encounter-add': (id) => {
    const c = campaign();
    c.encounter[id] = clamp((c.encounter[id] ?? 0) + 1, 0, 50);
    persist();
    if (ui.tab === 'encounter') renderAll();
    toast(`${monstersById.get(id)?.name ?? 'Mostro'} aggiunto all'incontro (×${c.encounter[id]})`);
  },
  'encounter-remove': (id) => {
    const c = campaign();
    c.encounter[id] = (c.encounter[id] ?? 0) - 1;
    if (c.encounter[id] <= 0) delete c.encounter[id];
    persist(); renderAll();
  },
  'share-encounter': () => shareText(encounterText()),
  'share-initiative': () => shareText(initiativeText()),
  'share-character': () => shareText(characterText()),
  'encounter-save': () => {
    const c = campaign();
    if (!Object.keys(c.encounter).length) return;
    const name = globalThis.prompt('Nome dell’incontro', `Incontro ${c.savedEncounters.length + 1}`);
    if (!name?.trim()) return;
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((n) => String(n).padStart(2, '0')).join('-');
    c.savedEncounters.unshift({ id: newId('enc'), name: name.trim(), date, monsters: { ...c.encounter } });
    persist(); renderAll();
    toast('💾 Incontro salvato');
  },
  'saved-load': (id) => {
    const c = campaign();
    const saved = c.savedEncounters.find((e) => e.id === id);
    if (!saved) return;
    c.encounter = { ...saved.monsters };
    persist(); renderAll();
    window.scrollTo(0, 0);
  },
  'saved-delete': (id) => {
    const c = campaign();
    c.savedEncounters = c.savedEncounters.filter((e) => e.id !== id);
    persist(); renderAll();
  },
  'suggest-run': () => {
    ui.suggestDifficulty = $('#suggest-difficulty').value;
    ui.suggestType = $('#suggest-type').value;
    const party = partyCharacters();
    ui.suggestions = {
      key: suggestKey(party),
      list: suggestEncounters(monsters, party.map((p) => p.level),
        { difficulty: ui.suggestDifficulty, type: ui.suggestType }),
    };
    renderAll();
  },
  'suggest-use': (index) => {
    const suggestion = ui.suggestions?.list[Number(index)];
    if (!suggestion) return;
    campaign().encounter = Object.fromEntries(
      suggestion.rows.map((row) => [row.monster.id, row.qty]));
    persist(); renderAll();
    window.scrollTo(0, 0);
  },
  'encounter-clear': () => {
    campaign().encounter = {};
    persist(); renderAll();
  },
  'encounter-start': () => {
    const c = campaign();
    for (const [monsterId, qty] of Object.entries(c.encounter)) {
      const monster = monstersById.get(monsterId);
      if (!monster) continue;
      for (let i = 0; i < qty; i += 1) {
        addMonsterToCombat(monster, qty > 1 ? ` ${i + 1}` : '');
      }
    }
    c.encounter = {};
    sortCombatants();
    c.round = 1;
    c.turnIndex = 0;
    logEvent('Nuovo incontro iniziato');
    ui.tab = 'combat';
    persist(); renderAll();
    toast('Incontro in combattimento ⚔️');
  },
  'combat-add-monster': (id) => {
    const monster = monstersById.get(id);
    if (!monster) return;
    const sameName = campaign().combatants
      .filter((x) => x.refId === id).length;
    addMonsterToCombat(monster, sameName ? ` ${sameName + 1}` : '');
    sortCombatants();
    persist();
    toast(`${monster.name} in combattimento`);
    if (ui.tab === 'combat') renderAll();
  },
  'combat-add-party': () => {
    const c = campaign();
    let added = 0;
    for (const p of partyCharacters()) {
      if (c.combatants.some((x) => x.kind === 'pg' && x.refId === p.id)) continue;
      c.combatants.push(sanitizeCombatant({
        kind: 'pg', refId: p.id, name: p.name,
        initiative: rollInitiative(p.stats.dex), dex: p.stats.dex,
        ac: armorClass(p), maxHp: maxHp(p), currentHp: p.currentHp,
      }));
      added += 1;
    }
    sortCombatants();
    persist(); renderAll();
    toast(added ? `${added} PG aggiunti` : 'Il gruppo è già in combattimento');
  },
  'reference-detail': (id, button) => {
    const records = button.dataset.kind === 'items' ? magicItems : conditionsRef;
    showReferenceDetail(records.find((r) => r.id === id), button.dataset.kind);
  },
  'condition-detail': (id, button) => {
    const name = button.dataset.name === 'Pronato' ? 'Prono' : button.dataset.name;
    showReferenceDetail(conditionsRef.find((r) => r.name === name), 'conditions');
  },
  'roll-dice': (id, button) => {
    const result = rollDiceExpression(button.dataset.expr);
    if (!result) return;
    const detail = result.rolls.length > 1
      ? ` (${result.rolls.join(' + ')}${result.modifier ? ` ${result.modifier > 0 ? '+' : '−'} ${Math.abs(result.modifier)}` : ''})`
      : '';
    const crit = result.expression.startsWith('1d20')
      ? (result.rolls[0] === 20 ? ' 💥 CRITICO!' : result.rolls[0] === 1 ? ' 💀 Fallimento critico' : '')
      : '';
    toast(`🎲 ${result.expression} → ${result.total}${detail}${crit}`, false, 6000);
  },
  'roll-initiative': () => {
    for (const combatant of campaign().combatants) {
      combatant.initiative = rollInitiative(combatant.dex);
    }
    sortCombatants();
    campaign().turnIndex = 0;
    persist(); renderAll();
  },
  'next-turn': () => { nextTurn(); persist(); renderAll(); },
  'combat-reset': () => {
    const c = campaign();
    c.combatants = c.combatants.filter((x) => x.kind === 'pg');
    c.round = 1;
    c.turnIndex = 0;
    persist(); renderAll();
    toast('Mostri rimossi dal combattimento');
  },
  'combat-remove': (id) => {
    removeCombatant(id);
    persist(); renderAll();
  },
  'combat-hp': (id, button) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    if (combatant) applyCombatHp(combatant, Number(button.dataset.delta));
    persist(); renderAll();
  },
  'combat-hp-custom': (id, button) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    const amount = Math.abs(Number($(`#hp-amount-${cssEscape(id)}`)?.value) || 0);
    if (combatant && amount) {
      applyCombatHp(combatant, amount * Number(button.dataset.sign));
    }
    persist(); renderAll();
  },
  'claim-xp': (id) => {
    const c = campaign();
    const combatant = c.combatants.find((x) => x.id === id);
    if (!combatant) return;
    c.xpPool += combatant.xp;
    logEvent(`${combatant.name} sconfitto: +${combatant.xp} XP nel bottino`);
    removeCombatant(id);
    persist(); renderAll();
    toast(`⭐ +${combatant.xp} XP nel bottino`);
  },
  'assign-xp': () => {
    const c = campaign();
    const recipients = [...document.querySelectorAll('.xp-recipient:checked')]
      .map((input) => state.characters.find((p) => p.id === input.value))
      .filter(Boolean);
    if (!recipients.length) { toast('Seleziona almeno un PG', true); return; }
    const { share, remaining } = splitXp(c.xpPool, recipients.length);
    for (const recipient of recipients) recipient.xp += share;
    c.xpPool = remaining;
    logEvent(`Assegnati ${share} XP a testa a ${recipients.map((r) => r.name).join(', ')}`);
    persist(); renderAll();
    toast(`⭐ ${share} XP a testa${remaining ? `, ${remaining} restano nel bottino` : ''}`);
  },
  'condition-add': (id) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    const name = $(`#condition-${cssEscape(id)}`)?.value;
    const rounds = Number($(`#condition-rounds-${cssEscape(id)}`)?.value);
    if (combatant && name) {
      combatant.conditions.push({
        name, roundsLeft: rounds > 0 ? rounds : null,
      });
    }
    persist(); renderAll();
  },
  'condition-remove': (id, button) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    combatant?.conditions.splice(Number(button.dataset.index), 1);
    persist(); renderAll();
  },
  'effect-remove': (id, button) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    const removed = combatant?.effects.splice(Number(button.dataset.index), 1)[0];
    if (removed?.concentration && combatant.kind === 'pg') {
      endConcentration(combatant.refId);
    }
    persist(); renderAll();
  },
  'combat-cast': (id) => {
    const combatant = campaign().combatants.find((x) => x.id === id);
    if (combatant) openCombatCastDialog(combatant);
  },
  'party-create': () => {
    const created = defaultCharacter({ name: `PG ${state.characters.length + 1}` });
    state.characters.push(created);
    campaign().partyIds.push(created.id);
    state.activeCharacterId = created.id;
    persist();
    switchMode('character');
    ui.tab = 'sheet';
    renderAll();
  },
  'party-add-existing': () => {
    const id = $('#party-add-select')?.value;
    if (id && !campaign().partyIds.includes(id)) campaign().partyIds.push(id);
    persist(); renderAll();
  },
  'party-remove': (id) => {
    campaign().partyIds = campaign().partyIds.filter((x) => x !== id);
    persist(); renderAll();
  },
  'open-character': (id) => {
    state.activeCharacterId = id;
    persist();
    switchMode('character');
  },
  'filter-level': (id, button) => {
    const level = Number(button.dataset.level);
    const levels = ui.spellFilters.levels;
    ui.spellFilters.levels = levels.includes(level)
      ? levels.filter((x) => x !== level) : [...levels, level];
    renderAll();
  },
  'filter-toggle': (id, button) => {
    const key = button.dataset.key;
    ui.spellFilters[key] = !ui.spellFilters[key];
    renderAll();
  },
  'slot-dot': (id, button) => {
    const c = character();
    const level = Number(button.dataset.level);
    const index = Number(button.dataset.index);
    const maximum = slotMaximums(c)[level];
    const available = maximum - c.slotsUsed[level];
    c.slotsUsed[level] = index < available
      ? maximum - index : maximum - index - 1;
    persist(); renderAll();
  },
  'resource-delta': (id, button) => {
    const c = character();
    const def = resourceDefinitions(c).find((d) => d.key === button.dataset.key);
    if (def) {
      c.resources[def.key] = clamp(
        (c.resources[def.key] ?? def.max) + Number(button.dataset.delta), 0, def.max);
    }
    persist(); renderAll();
  },
  'cast-filter': (id, button) => {
    ui.castFilter = button.dataset.key;
    renderAll();
  },
  'master-kind': (id, button) => {
    ui.masterKind = button.dataset.key;
    renderAll();
  },
  'spell-sort': (id, button) => {
    ui.spellSort = button.dataset.key;
    renderArchiveResults();
    // Si riparte dall'inizio dell'elenco riordinato.
    $('#archive-results').scrollIntoView();
    window.scrollBy(0, -document.querySelector('.app-header, header').offsetHeight);
  },
  'scroll-top': () => window.scrollTo({ top: 0, behavior: 'smooth' }),
  'short-rest': () => doRest('short'),
  'long-rest': () => doRest('long'),
  'sheet-save': () => saveSheet(),
  'list-add': (id, button) => {
    const key = button.dataset.key;
    const input = $(`#list-input-${cssEscape(key)}`);
    const item = input?.value.trim();
    if (!item) return;
    const c = character();
    c.lists[key] = [...(c.lists[key] ?? []), item];
    persist(); renderAll();
  },
  'list-remove': (id, button) => {
    const c = character();
    c.lists[button.dataset.key]?.splice(Number(button.dataset.index), 1);
    persist(); renderAll();
  },
};

const UNDOABLE = {
  'encounter-clear': 'Incontro svuotato',
  'suggest-use': 'Incontro sostituito',
  'saved-load': 'Incontro richiamato',
  'saved-delete': 'Incontro salvato eliminato',
  'encounter-start': 'Incontro in combattimento',
  'combat-reset': 'Mostri rimossi',
  'combat-remove': 'Combattente rimosso',
  'condition-remove': 'Condizione rimossa',
  'effect-remove': 'Effetto rimosso',
  'party-remove': 'PG tolto dal gruppo',
  'list-remove': 'Voce rimossa',
  'short-rest': 'Riposo breve',
  'long-rest': 'Riposo lungo',
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const name = button.dataset.action;
  const action = actions[name];
  if (!action) return;
  if (ui.tab === 'search' && RECENT_ACTIONS.includes(name)) {
    noteRecent(ui.masterKind, button.dataset.id);
  }
  const run = () => action(button.dataset.id, button);
  if (UNDOABLE[name]) withUndo(UNDOABLE[name], run);
  else run();
});

let searchTimer;
document.addEventListener('input', (event) => {
  const { id, value } = event.target;
  if (id === 'master-query') {
    ui.masterQuery = value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderSearchResults, 120);
  }
  if (id === 'archive-query') {
    ui.spellFilters.query = value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderArchiveResults, 120);
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (target.id === 'monster-type') { ui.monsterType = target.value; renderSearchResults(); }
  if (target.id === 'max-cr') { ui.maxCr = target.value; renderSearchResults(); }
  if (target.id === 'archive-class') { ui.spellFilters.className = target.value; renderArchiveResults(); }
  if (target.id === 'archive-school') { ui.spellFilters.school = target.value; renderArchiveResults(); }
  if (target.dataset.initiative) {
    const combatant = campaign().combatants
      .find((x) => x.id === target.dataset.initiative);
    if (combatant) {
      combatant.initiative = Number(target.value) || 0;
      sortCombatants();
      persist(); renderAll();
    }
  }
  const partyField = (attribute, apply) => {
    const id = target.dataset[attribute];
    if (!id) return;
    const p = state.characters.find((x) => x.id === id);
    if (p) { apply(p); persist(); renderAll(); }
  };
  partyField('partyHp', (p) => {
    p.currentHp = clamp(Number(target.value) || 0, 0, maxHp(p));
    const combatant = characterCombatant(p.id);
    if (combatant) combatant.currentHp = p.currentHp;
  });
  partyField('partyLevel', (p) => {
    p.level = clamp(Number(target.value) || 1, 1, 20);
    Object.assign(p, sanitizeCharacter(p));
  });
  partyField('partyXp', (p) => { p.xp = Math.max(0, Number(target.value) || 0); });
});

/* ---------------- Avvio ---------------- */

function importFromHash() {
  // Il Grimorio vive su un'altra origine: il suo redirect passa il
  // personaggio nel frammento URL (mai inviato al server), qui lo
  // importiamo e puliamo subito la barra degli indirizzi.
  const match = globalThis.location?.hash.match(/#import-grimorio=([A-Za-z0-9_-]+)/);
  if (!match) return false;
  try {
    const base64 = match[1].replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    state = applyGrimorioImport(state, raw);
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  } catch {
    return false;
  }
}

async function init() {
  const imported = importFromHash();
  applyTheme();
  renderHeader();
  try {
    const database = await loadDatabase();
    monsters = database.monsters;
    spells = database.spells;
    monstersById = new Map(monsters.map((m) => [m.id, m]));
    spellsById = new Map(spells.map((s) => [s.id, s]));
    magicItems = database.items ?? [];
    conditionsRef = database.conditions ?? [];
    if (database.failures.length) {
      showNotice(`Alcuni file di dati non si sono caricati (${database.failures.join(', ')}). `
        + 'Se sei offline, ricarica una volta con la rete attiva.');
    }
  } catch (error) {
    showNotice(`Database non caricato: ${error.message}`);
  }
  persist();
  renderAll();
  if (imported) toast('🧙 Personaggio importato dal Grimorio');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch(() => {});
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
}

init();

// L'intestazione cambia altezza (slot, concentrazione, testo grande).
const appHeader = $('.app-header');
new ResizeObserver(() => document.documentElement.style
  .setProperty('--header-h', `${appHeader.offsetHeight}px`)).observe(appHeader);
