# DM Assistant

Strumento per Dungeon Master (D&D 3.5 e 5e) pensato per il telefono:
ricerca di mostri e incantesimi, tracker di combattimento con iniziativa,
round e turni, gestione del party e divisione degli XP. Funziona offline
come PWA installabile.

È un sito statico senza dipendenze e senza build: si pubblica così com'è
(per esempio con GitHub Pages) e si prova in locale con un qualsiasi
server statico:

```sh
python3 -m http.server 8000
# poi apri http://localhost:8000
```

## Struttura

| File | Ruolo |
| --- | --- |
| `index.html` | Scheletro statico delle tre sezioni (Cerca, Combat, PG) |
| `css/style.css` | Tutti gli stili (niente stili inline nel JS) |
| `js/app.js` | Rendering e gestione eventi |
| `js/core/rules.js` | Regole pure: modificatori, PF, CA, GS, XP, tiri |
| `js/core/state.js` | Stato versionato, persistenza e migrazione dai vecchi dati |
| `js/core/data.js` | Caricamento e ricerca nei database JSON |
| `data/monsters/`, `data/spells/` | Database divisi per edizione e fascia |
| `sw.js` | Service worker: precache completa, funzionamento offline |

I dati di sessione (party, combattimento, XP, diario) vivono in
`localStorage` sotto la chiave `dm_assistant_v2`. Al primo avvio vengono
importati automaticamente i dati salvati dalla versione precedente
(chiavi `dm_party`, `dm_active_pgs`, `dm_total_xp`, `dm_log`).

Note sul modello dei dati:

- `hpBase` di un PG è la base senza bonus Costituzione; i PF massimi sono
  `hpBase + livello × mod. Cos`, calcolati in un unico posto (`maxHp`).
- Gli XP dei mostri seguono la tabella standard per GS e finiscono in un
  "bottino" da dividere tra i PG selezionati; il resto della divisione
  resta nel bottino.
- Un mostro a 0 PF resta in campo come "a terra": gli XP si riscuotono
  esplicitamente, così un tocco sbagliato non fa sparire nessuno.

## Test

```sh
node --test tests/*.test.mjs
```

## Pubblicare una nuova versione

Aumenta `APP_VERSION` in `sw.js`: i client scaricheranno i file nuovi e
la vecchia cache verrà rimossa.
