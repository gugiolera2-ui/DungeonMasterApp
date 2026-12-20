# Tavolo Arcano — D&D 5e

Copyright © 2026 Antonio Zuccolo ([@gugiolera2-ui](https://github.com/gugiolera2-ui))

Un'unica PWA da tavolo che fonde **DM Assistant** e **Grimorio**:
modalità **Master** (ricerca, costruttore di incontri, combattimento,
gruppo) e modalità **Personaggio** (grimorio completo), con profili
multipli: più campagne e più personaggi nella stessa app.

Solo D&D 5e: le regole 3.5 sono state abbandonate nella fusione.

## Funzioni

- **Database unico**: 392 incantesimi, 340 mostri (bestiario SRD 5.1
  completo più le varianti custom), 362 oggetti magici e 15 condizioni,
  tutto in italiano, con ricerca fuzzy tollerante ai refusi e dadi
  cliccabili nelle schede.
- **Costruttore di incontri**: budget XP, moltiplicatore e difficoltà
  calcolati sulle soglie del gruppo; invio in combattimento in un tocco.
- **Combattimento**: iniziativa, round e turno, PF sincronizzati col
  gruppo, condizioni con scadenza a round, effetti e durate degli
  incantesimi nel tracker, tiro salvezza di concentrazione ricordato
  quando chi si concentra subisce danni.
- **Incantatori nemici**: i mostri con Spellcasting (33 nel bestiario)
  hanno preparati e slot propri, consumati lanciando dal tracker.
- **Grimorio**: preparati, preferiti, lancio con slot/potenziamento/
  rituale, concentrazione, risorse di classe, riposi, cinque temi.
- **Profili e backup unico**: campagne e personaggi separati; un solo
  file di backup esportabile/importabile (accetta anche i backup delle
  due app precedenti).
- **Migrazione automatica**: al primo avvio importa gruppo/combattimento
  da DM Assistant (`dm_assistant_v2`, legacy `dm_*`) e personaggio/tema
  da Grimorio (`grimorio_v2`, legacy `character`).
- **Offline**: PWA con precache completo di codice e database.

## Architettura

Vanilla JavaScript, nessun build step.

- `index.html` — guscio statico, dialoghi nativi.
- `css/style.css` — stili e cinque temi.
- `js/app.js` — sola interfaccia, eventi delegati.
- `js/core/rules.js` — regole pure 5e: slot, CD, risorse, GS/XP,
  soglie incontro, durate, concentrazione.
- `js/core/state.js` — stato versionato con profili, sanitizzazione,
  migrazioni, backup.
- `js/core/data.js` — caricamento database e ricerca.
- `data/monsters/`, `data/spells/` — database JSON.
- `sw.js` — service worker; alzare `APP_VERSION` a ogni rilascio.

## Sviluppo

```bash
python3 -m http.server 8000   # poi apri http://localhost:8000
node --test tests/*.test.mjs
```

Lo stato vive in `localStorage` sotto la chiave `tavolo_arcano_v1`.

## Licenza

Il codice di Tavolo Arcano è software libero, distribuito con licenza
**GNU General Public License v3.0** (vedi file `LICENSE`): puoi usarlo,
studiarlo, modificarlo e ridistribuirlo, a patto che le versioni
modificate restino libere con la stessa licenza.

## Crediti e licenza dei dati

Mostri, oggetti magici e condizioni includono materiale del
**System Reference Document 5.1** di Wizards of the Coast LLC,
distribuito con licenza
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/),
in forma machine-readable dal progetto
[5e-bits/5e-database](https://github.com/5e-bits/5e-database),
tradotto in italiano. Gli incantesimi provengono dal Grimorio dell'autore.
App fan-made non ufficiale, senza affiliazione con Wizards of the Coast.
