# Note di architettura: integrazione con phase.rs

Risultato della Milestone 0 di [PLAN.md](PLAN.md): come l'app si collega a phase.rs, con i punti di contatto esatti e ciò che è stato provato.

I percorsi di codice sono relativi alla radice di phase.rs al commit `022f748` (23/12/2026); i numeri di riga valgono solo per quel commit. "Hot-seat" indica una partita in cui una sola persona gioca tutti i posti dallo stesso schermo. I posti sono P1-P6 nell'app e 0-5 nel motore.

## 1. In breve

- **Non serve nessuna patch a phase.rs.** Bastano la sua configurazione di build e codice nostro attorno.
- **Il board si costruisce con i comandi di debug**, in un'istanza del motore nostra che si chiude subito dopo. Lo stato esportato arriva alla UI come se fosse una partita salvata.
- **La UI di phase.rs è una build separata**, mostrata in un iframe servito dalla stessa origine sotto `/phase/`.
- **L'hot-seat si ottiene con due moduli nostri** (circa 30 righe di codice), inseriti dalla nostra configurazione di build. La vista segue sempre chi deve agire.
- Con questa struttura lo scenario di accettazione della Milestone 3 funziona già nella UI di phase.rs con 2, 4, 5 e 6 giocatori, a 844x390, con input reale.
- **La zona Stack e la fase Declare Blockers non si possono impostare direttamente** (sezione 5.4): il piano le esclude dalla prima versione del Builder.

## 2. Cosa è stato provato

| Prova | Dove | Giocatori |
|---|---|---|
| Avvio Commander, uscita dal mulligan, giro completo di priorità | motore | 2, 3, 4, 5, 6 |
| Scenario della Milestone 3: istantaneo di P1, counter di un altro giocatore, tutti passano, lo stack si risolve | UI, input reale | 2, 4, 5, 6 |
| Scenario costruito in un Web Worker del browser e consegnato all'iframe | browser | 4, 5 |
| Un attaccante per ogni avversario, con blocchi decisi dal posto di ciascun difensore | UI, input reale (5 solo nel motore) | 4, 5 |
| Ritorno al Builder con stato conservato e secondo avvio | UI, input reale | 2, 4, 5, 6 |
| Undo | UI, input reale | 4 |
| Tassa e danni da comandante già accumulati | motore (i danni anche nella UI) | 4 |
| Stato con magie in pila o attaccanti dichiarati, esportato e ricaricato | motore | 5 |
| Type-check dei nostri moduli insieme al client di phase.rs | `tsc` | - |

Condizioni: Chrome headless su un Mac M2 con 8 GB, motore WASM prodotto dalla CI di phase.rs per lo stesso commit (profilo di test `wasm-e2e`, 165 MB), dati carte pubblicati il 23/12/2026 (36.409 voci).

**Non provato:**

- telefoni reali e Safari/iOS (memoria, audio, bordi dello schermo);
- il motore compilato in modalità release;
- la compilazione di phase.rs su questo Mac, dove Rust non è installato;
- i token e la gran parte delle carte: le prove ne hanno usate circa 50.

## 3. Risposte alle domande della milestone

| Domanda | Risposta | Sezione |
|---|---|---|
| Schema di GameState | Circa 130 campi, 18 obbligatori. Non va scritto a mano: lo produce il motore | 8 |
| Avvio da uno stato custom | La UI legge una partita salvata da IndexedDB e la ripristina nel motore | 6.2 |
| Costruzione del board e mulligan | Funziona. `SetPhase` salta il mulligan; le mani iniziali si rimettono nella libreria | 5.2 |
| Oggetti in pila o attaccanti già dichiarati | Non con i comandi di debug. Sì eseguendo le azioni vere nel motore prima della consegna | 5.4 |
| Partita locale a 4 e 5 giocatori senza AI | Funziona da ogni posto, con la mano di chi agisce visibile, grazie ai nostri due moduli | 6.3 |
| Danni e tassa del comandante | Nessun comando: si modificano due campi dello stato esportato e si ricarica | 5.5 |
| Montaggio della UI | Build separata in un iframe | 6, 9 |
| Modalità hot-seat esistente | `mode=local` esiste e non avvia l'AI, ma resta ferma sul posto 0 | 6.3 |
| Elenco delle carte supportate | `coverage-data.json`, campo `supported` | 7 |

## 4. Flusso completo

```
Builder (BoardState)
   |  ScenarioLoader: traduttore puro -> lista ordinata di comandi
   v
Web Worker nostro con il motore WASM
   avvio partita -> comandi di debug -> esportazione dello stato
   |  JSON (1-1,5 MB); poi il worker si chiude
   v
IndexedDB "phase-game-state", chiave "phase-game:<id>"
   |  SimulatorView: crea l'iframe
   v
/phase/index.html?open=/game/<id>?mode=local&players=N
   config.js nostro imposta l'indirizzo -> parte il client di phase.rs
```

## 5. ScenarioLoader: costruire il board

### 5.1 Funzioni del motore

Modulo `client/src/wasm/engine_wasm.js`, generato da `crates/engine-wasm/src/lib.rs`.

| Funzione | Riga | Uso |
|---|---|---|
| `load_card_database(bytes)` | 1442 | Carica `card-data.json` |
| `getFormatRegistry()` | 2003 | Il `default_config` di Commander: 40 punti vita, 2-6 giocatori, 21 danni |
| `initialize_game(mazzi, seed, formato, match, giocatori, primo)` | 2618 | Avvia la partita |
| `submit_action(posto, azione)` | 3182 | Invia comandi di debug e azioni di gioco |
| `get_legal_actions_for_viewer_js(posto)` | 5054 | Azioni legali di un giocatore |
| `export_game_state_json()` | 5556 | Esporta lo stato completo |
| `import_game_state(json)` | 5842 | Ricarica lo stato, controllandolo |
| `clear_game_state()` | 1415 | Svuota il motore |

`submit_action` risponde in tre modi, tutti da gestire: `{status: "applied", result}`, `{status: "rejected", rejection: {code, message, ...}}`, oppure una stringa `"Engine error: ..."`.

### 5.2 Sequenza provata

1. Avviare il motore e caricare i dati carte.
2. `initialize_game` con un mazzo fittizio per posto, nella forma `{player, opponent, ai_decks: [...]}`. Ogni mazzo è `{main_deck: ["Wastes", ... 99 volte], commander: ["Nome"]}`; con due comandanti le carte del mazzo sono 98. Wastes è legale con qualunque comandante, quindi non serve calcolare l'identità di colore.
3. `SetPhase` con fase e giocatore attivo: salta il mulligan e assegna la priorità al giocatore attivo.
4. Rimettere nella libreria le 7 carte iniziali di ogni giocatore (`MoveToZone`). Restano 99 carte a testa: nessuno perde per libreria vuota.
5. Creare le carte nell'ordine di inserimento, così il motore assegna timestamp progressivi. L'id del nuovo oggetto è il valore di `next_object_id` letto subito prima di `CreateCard`.
6. Impostare stato delle carte, segnalini e punti vita.
7. Spostare i comandanti nella zona voluta e chiudere le scelte in sospeso (sezione 5.5).
8. Inviare `SetPriorityPassingMode {mode: "FullControl"}` per ogni giocatore, dal suo posto. Senza, i posti che non hanno risposte utili passano da soli.
9. Esportare lo stato, scrivere tassa e danni del comandante, poi `clear_game_state`, `import_game_state` ed esportazione finale.
10. Chiudere il worker.

### 5.3 Comandi di debug

Forma: `{type: "Debug", data: {type: <comando>, data: {...}}}`. Definizione: `crates/engine/src/types/actions.rs:1289`, tipi TypeScript in `client/src/adapter/types.ts:3971`.

In una partita locale li può inviare solo il posto 0, anche per gli oggetti altrui. Con `allow_debug_actions: true` nel formato il motore li accetta da tutti. Dovrebbe bastare per usare da ogni posto gli strumenti Sandbox della UI, che però non sono stati provati.

| Cosa | Comando e dati |
|---|---|
| Creare una carta | `CreateCard {card_name, owner, zone, run_etb: false}` |
| Spostare | `MoveToZone {object_id, to_zone, simulate: false}` |
| TAP | `SetTapped {object_id, tapped}` |
| Debolezza da evocazione | `SetSummoningSickness {object_id, sick}` |
| Segnalini | `ModifyCounters {object_id, counter_type: "P1P1" o "loyalty", delta}` |
| Punti vita | `SetLife {player_id, life}` |
| Controllore diverso dal proprietario | `SetController {object_id, controller}` |
| Aure ed equipaggiamenti | `Attach {object_id, target: {type: "Object", data: <id>}}` |
| Carta trasformata | `SetFaceState {object_id, transformed: true}` |
| Fase e giocatore attivo | `SetPhase {phase, active_player}` |
| Applicare le azioni di stato | `RunStateBasedActions` |

Trappole:

- Una creatura appena creata ha la debolezza da evocazione. Il default del piano è l'opposto, quindi va sempre inviato `sick: false`.
- `CreateCard` ignora `attach_to`: dopo la creazione serve `Attach`.
- I planeswalker entrano già con la fedeltà stampata: `delta` è la differenza rispetto a quella.
- L'errore per una carta sconosciuta non ne riporta il nome. Il loader deve ricordare quale comando ha inviato.

### 5.4 Fasi, stack e combattimento

`SetPhase` svuota la pila, azzera il combattimento e non fa scattare gli effetti "all'inizio di". Per farli scattare si imposta lo step precedente e si fanno passare tutti. I permanenti TAPpati restano tali.

| Fase scelta nel Builder | Cosa fa il loader |
|---|---|
| Upkeep | `SetPhase Untap`, poi tutti passano: i trigger sono in pila |
| Draw | `SetPhase Draw`. Entrarci passando da Upkeep fa pescare una carta fittizia |
| Main 1, Main 2 | `SetPhase PreCombatMain` o `PostCombatMain` |
| Declare Attackers | `SetPhase BeginCombat`, poi tutti passano: il motore chiede gli attaccanti. Se nessuna creatura può attaccare, salta il combattimento |
| Declare Blockers | Solo dopo una dichiarazione vera di attaccanti |
| End Step | `SetPhase End`, oppure da `PostCombatMain` passando, per i trigger |

I trigger sono stati provati con Upkeep; per gli altri step il metodo è lo stesso.

Impostare direttamente `DeclareAttackers` o `DeclareBlockers` è inutile: dà priorità senza chiedere nessuna dichiarazione. Allo stesso modo `CreateCard` nella zona Stack crea una carta che non è una magia in pila.

Partire con la pila o il combattimento già in corso è comunque possibile: il loader esegue le azioni vere (`CastSpell`, `ChooseTarget`, `DeclareAttackers`) e poi esporta. Servono però bersagli e scelte che il Builder oggi non raccoglie.

### 5.5 Comandante

- **Scelta:** si dichiara nel mazzo all'avvio, anche due con Partner.
- **Zona:** con `MoveToZone`. Se finisce nel cimitero o in esilio, il motore chiede se riportarlo nella zona di comando. Prima della consegna il loader invia `RunStateBasedActions` e risponde con `DecideOptionalEffect {accept: false}`.
- **Tassa:** `state.commander_cast_count = {"<id oggetto>": <lanci precedenti>}`. Con 2 lanci Krenko passa da 2 a 6 mana generici.
- **Danni:** `state.commander_damage = [{player, commander: <id oggetto>, damage}]`. A 21 il giocatore perde.
- **Comandante che il formato non accetta:** avviare con un comandante provvisorio, rimuoverlo con `RemoveObject`, creare la carta voluta e impostare `is_commander: true` nello stato esportato.

### 5.6 Errori da mostrare nel Builder

`initialize_game` rifiuta i mazzi illegali con `{error: true, reasons: [...]}`. Il prefisso indica il posto: `Player deck:` è P1, `AI opponent deck:` è P2, `AI player 2 deck:` è P3, `AI player 3 deck:` è P4 e così via.

## 6. SimulatorView: mostrare la UI di phase.rs

### 6.1 Build

La nostra configurazione Vite importa quella di phase.rs e la modifica in memoria (codice nell'appendice):

| Modifica | Motivo |
|---|---|
| `base: "/phase/"` | La UI vive accanto alla nostra app |
| Via il plugin PWA e la registrazione del service worker | Non deve interferire con la nostra PWA |
| Via la compressione | Inutile per la build locale |
| Alias `@wasm/engine` verso il nostro modulo | Hot-seat (6.3) |
| Un `import` in più in coda a `client/src/main.tsx` | Hot-seat (6.3) |
| Variabili `CARD_DATA_URL=/phase/card-data.json` e `DATA_BASE_URL=/phase` | Percorsi dei dati |

File da servire oltre alla build:

- `/phase/card-data.json`: i dati carte generati per lo stesso commit del motore.
- `/phase/scryfall-data.json`: indice delle immagini, 40 MB (3,4 MB compresso con brotli). Senza, le carte mostrano solo il nome. Le immagini arrivano da scryfall.io, quindi richiedono la rete.
- `/audio/`: copia della cartella `audio` della build nella radice del sito, perché gli effetti sonori usano percorsi assoluti.

Altre richieste danno 404 senza conseguenze sulla partita: `/logo.webp`, `/feeds/*.json`, `/phase/decks.json`, `/phase/card-data-meta.json`.

### 6.2 Consegna dello stato

1. Scrivere lo stato (oggetto, non stringa) in IndexedDB: database e store `phase-game-state`, chiave `phase-game:<id>` (`client/src/services/gamePersistenceStore.ts:9`, `client/src/constants/storage.ts:43`).
2. Impostare le preferenze in `localStorage["phase-preferences"]`, nella forma `{state: {...}, version: 43}`: `priorityPassingMode: "FullControl"` e, a `true`, `dismissedFlowHelpNudge`, `dismissedSandboxToolsNudge` e `dismissedReportCardNudge`, che spengono i suggerimenti iniziali. Vanno unite a quelle esistenti e scritte prima di creare l'iframe.
3. Creare l'iframe con `/phase/index.html?open=<indirizzo codificato>`.
4. `config.js` viene caricato prima del client e phase.rs prevede che chi lo ospita lo sostituisca (`client/index.html:50`). Il nostro legge `open` e imposta `/game/<id>?mode=local&players=N`.

L'app e phase.rs condividono localStorage e IndexedDB: le nostre chiavi devono avere un prefisso diverso da `phase`.

### 6.3 Hot-seat

phase.rs ha una modalità `local` senza AI, ma la sua UI legge sempre la partita dal posto 0: al primo passaggio di priorità resta bloccata su P2. Due moduli nostri risolvono il problema:

- `engine.ts` prende il posto di `@wasm/engine` e fa sì che stato e azioni legali letti dalla UI siano quelli di chi deve agire;
- `seat.ts` mantiene aggiornato il posto locale negli store della UI.

Chi deve agire lo dice il motore, nel campo `derived.unique_authorized_submitter` (`crates/engine/src/game/derived_views.rs:1766`). È stato provato con priorità, bersagli, attacchi e blocchi.

Limiti:

- Quando più giocatori devono decidere insieme il motore non ne indica uno solo, e la vista resta su P1. Succede soltanto nel mulligan, che il loader salta.
- Questa build serve solo per l'hot-seat: non va usata per giocare contro l'AI.
- Ogni aggiornamento della vista costa una lettura in più dello stato, circa 15-20 ms su questo Mac.

### 6.4 Indicare chi agisce

La UI chiama "You" chiunque stia agendo. La nostra app può leggere il posto dall'iframe, nell'attributo `data-player-hud` dell'elemento dentro `[data-player-hud-anchor]`, e mostrare "Agisce P3".

La nostra barra non va messa in alto al centro: lì phase.rs mostra le istruzioni durante la scelta dei bersagli.

### 6.5 Ritorno al Builder

Basta rimuovere l'iframe: il Builder resta montato e conserva il suo stato. Conviene poi cancellare da IndexedDB `phase-game:<id>` e `phase-game-checkpoints:<id>`, e usare un id nuovo a ogni avvio.

Dal menu di phase.rs si può scegliere "Main Menu", che porta l'iframe su `/`. L'app se ne accorge da `iframe.contentWindow.location.pathname` e può tornare al Builder.

### 6.6 Limiti della UI di phase.rs

- **L'Undo non funziona con la pila piena.** Registra solo passaggi, attacchi, blocchi e abilità attivate a pila vuota (`client/src/constants/game.ts:20`). Per riprovare una risposta si ricarica lo scenario.
- Con Full Control i pulsanti "Resolve all" e "End turn" si fermano subito: è una regola del motore.
- Sotto i 1024 px la mano si gioca toccandola, poi scegliendo la carta nel pannello che si apre.
- Si vede il board di un avversario alla volta. Con 5-6 giocatori il pannello della pila copre l'ultimo avversario, ma si può ridurre o spostare.

### 6.7 Tempi e memoria

Una misura per riga, su questo Mac, con file locali e motore di test: sono ordini di grandezza.

| Dati carte caricati | Dall'avvio al tavolo giocabile | Picco di memoria della pagina |
|---|---|---|
| Solo le carte usate, nel worker e nell'iframe | 2,2 s | 1,1 GB |
| Tutte nell'iframe, solo quelle usate nel worker | 3,5 s | 1,5 GB |
| Tutte in entrambi | 6,6 s | 1,3 GB |

La memoria è il rischio principale per i telefoni. Il motore di release dovrebbe ridurla: pesa 58 MB invece di 165 (16,9 MB compresso).

## 7. CardCatalog: carte supportate

`scripts/gen-card-data.sh` produce i due file da cui generare l'indice locale:

- `coverage-data.json`: `cards[].card_name` e `cards[].supported`;
- `card-data.json`: nome, costo, tipi, identità di colore, `scryfall_oracle_id`, legalità.

Regole per costruirlo, verificate sui dati del 23/12/2026:

- unire i due file sul nome in minuscolo;
- scartare le 55 chiavi di `card-data.json` che terminano con un id tra parentesi quadre: sono facce di altre carte con lo stesso nome;
- scartare le facce secondarie (`layout` presente e `face_index` maggiore di 0).

Restano 29.485 carte supportate, di cui 28.517 legali in Commander. Un indice con nome, id, tipi e costo pesa circa 2,6 MB, 1 MB compresso.

Il motore offre anche `search_cards_js`, ma impiega 50-80 ms a ricerca, richiede tutti i dati carte in memoria e non distingue le carte non supportate. Per l'autocomplete conviene l'indice.

`supported` significa che il motore riconosce tutto il testo della carta, non che ogni interazione sia stata provata.

## 8. Schema minimo di GameState

`import_game_state` e il pulsante "Load Game State" accettano `{state, block_history_format?, precast_shortcut_runtime?}`, oppure direttamente il contenuto di `state`.

I campi obbligatori sono stati trovati togliendone uno alla volta da uno stato reale. "Obbligatorio" vuol dire che senza il caricamento fallisce; gli altri hanno un default, ma ometterli può cambiare il comportamento. **L'adapter non deve costruire questo JSON**: lo esporta dal motore e modifica solo i campi della sezione 5.5.

**Stato (18 campi):**

| Campo | Esempio |
|---|---|
| `turn_number`, `active_player`, `priority_player`, `priority_pass_count` | `1`, `0`, `0`, `0` |
| `phase` | `"PreCombatMain"` |
| `waiting_for` | `{"type": "Priority", "data": {"player": 0}}` |
| `players` | un elemento per giocatore |
| `objects` | `{"404": {...}}`, tutte le carte per id |
| `battlefield`, `exile`, `stack` | `[403, 404]`, `[]`, `[]` |
| `next_object_id`, `next_timestamp` | `408`, `6` |
| `lands_played_this_turn`, `max_lands_per_turn` | `0`, `1` |
| `rng_seed` | `7` |
| `resolution_frames`, `resolution_state_version` | interni al motore |

**Giocatore (9 campi):** `id`, `life`, `library`, `hand`, `graveyard`, `mana_pool`, `poison_counters`, `has_drawn_this_turn`, `lands_played_this_turn`.

**Oggetto (25 campi):** `id`, `card_id`, `name`, `owner`, `controller`, `zone`, `tapped`, `face_down`, `flipped`, `transformed`, `counters`, `attachments`, `timestamp`, `damage_marked`, `dealt_deathtouch_damage`, `mana_cost`, `card_types`, `color`, `base_color`, `keywords`, `base_keywords`, `abilities`, `trigger_definitions`, `static_definitions`, `replacement_definitions`.

Valori di `phase`: `Untap`, `Upkeep`, `Draw`, `PreCombatMain`, `BeginCombat`, `DeclareAttackers`, `DeclareBlockers`, `CombatDamage`, `EndCombat`, `PostCombatMain`, `End`, `Cleanup`.

## 9. Patch e punti di contatto

**Patch necessarie: nessuna.**

L'unica candidata era l'hot-seat. Una patch su 7 file funzionava, ma andava in conflitto già con la versione di phase.rs di due giorni prima. I moduli della sezione 6.3 ottengono lo stesso risultato agganciandosi a punti presenti senza interruzioni in tutte le versioni controllate, dal 31/08/2026 a oggi.

Per il montaggio è stata scartata l'importazione dei componenti React nella nostra app. Avrebbe richiesto di replicare la configurazione di build di phase.rs (decine di costanti globali, Tailwind, font, stili globali) e di allineare le nostre dipendenze alle sue a ogni aggiornamento.

Da ricontrollare a ogni aggiornamento:

| Punto di contatto | Dove | Come ci si accorge di un cambiamento |
|---|---|---|
| Funzioni del motore | `crates/engine-wasm/src/lib.rs` | type-check, contract test |
| Comandi di debug | `crates/engine/src/types/actions.rs:1289` | type-check, contract test |
| `commander_cast_count`, `commander_damage` | `crates/engine/src/types/game_state.rs:38743`, `:38909` | contract test |
| `derived.unique_authorized_submitter` | `crates/engine/src/game/derived_views.rs:1766` | contract test |
| Alias `@wasm/engine` | `client/vite.config.ts:364` | la build si ferma con un errore |
| Ingresso `src/main.tsx` | `client/index.html:51` | la build si ferma con un errore |
| `GAME_MODE_TRAITS`, `useGameStore` | `client/src/stores/gameStore.ts:139` | type-check |
| `activePlayerId` | `client/src/stores/multiplayerStore.ts:1751` | type-check |
| Partite salvate in IndexedDB | `client/src/services/gamePersistenceStore.ts:9` | smoke test |
| Indirizzo `/game/:id?mode=local&players=N` | `client/src/App.tsx:156`, `client/src/pages/GamePage.tsx:368` | smoke test |
| `config.js` | `client/index.html:50` | smoke test |
| Preferenze | `client/src/stores/preferencesStore.ts:994` | smoke test |
| Attributi `data-player-hud*` | `client/src/components/board/PlayerArea.tsx:773`, `client/src/components/hud/PlayerHud.tsx:271` | smoke test |
| `coverage-data.json`, `card-data.json` | `scripts/gen-card-data.sh` | generazione dell'indice |

## 10. Effetti sulle milestone successive

**Milestone 0B**

- Versioni richieste: Rust `nightly-2026-11-19` con target `wasm32-unknown-unknown`, `wasm-bindgen-cli` 0.2.121, pnpm 9.15.9.
- Gli script di phase.rs riscrivono file tracciati da git, come `client/src/wasm/*.d.ts`: la copia di build serve anche senza patch.
- La compilazione avviene con GitHub Actions nel nostro repository. phase.rs pubblica il motore di ogni release, ma non il file JavaScript che gli corrisponde in una forma riutilizzabile; gli artifact della sua CI contengono entrambi, ma scadono dopo un giorno.
- Dati carte e motore devono venire dallo stesso commit: con uno schema diverso il caricamento fallisce.

**Milestone 1 e 2** (già recepite nel piano)

- Declare Blockers non è nel selettore di fase: servirebbero nel Builder gli attaccanti e i giocatori attaccati.
- Lo Stack non è una zona di destinazione: la magia si mette in mano e si lancia nella simulazione. Per averla già in pila il Builder dovrebbe chiedere bersagli e modalità.

**Milestone 3**

- Le librerie fittizie non richiedono lavoro: sono i mazzi usati per l'avvio.
- Decidere tra Full Control, in cui ogni posto passa a mano, e Standard, più rapido ma con passaggi automatici.

**Milestone 4**

- Provare presto la memoria su un telefono reale. Se non basta, servire all'iframe solo i dati delle carte in gioco: funziona, ma va deciso come generarli.

## Appendice: codice provato

Prototipi usati nelle prove, con i percorsi adattati al progetto. `<phase>` è la copia di build di phase.rs.

`src/adapters/phase/simulator/engine.ts`

```ts
import * as engine from "@wasm/engine-upstream";
export * from "@wasm/engine-upstream";
export { default } from "@wasm/engine-upstream";

type State = { derived?: { unique_authorized_submitter?: number } } | null;

/** Chi deve agire secondo il motore; posto 0 quando non c'è nessuno (partita finita). */
const actingSeat = (state: State): number => state?.derived?.unique_authorized_submitter ?? 0;

export function get_game_state(): ReturnType<typeof engine.get_game_state> {
  const state = engine.get_game_state();
  const seat = actingSeat(state);
  return seat === 0 ? state : engine.get_filtered_game_state(seat);
}

export function get_legal_actions_for_viewer_js(
  _viewer: number,
): ReturnType<typeof engine.get_legal_actions_for_viewer_js> {
  return engine.get_legal_actions_for_viewer_js(actingSeat(engine.get_game_state()));
}
```

`src/adapters/phase/simulator/seat.ts`

```ts
import { GAME_MODE_TRAITS, useGameStore } from "@phase/stores/gameStore";
import { useMultiplayerStore } from "@phase/stores/multiplayerStore";

// Una partita locale prende il posto dallo store, come una online, invece di essere sempre il posto 0.
Object.assign(GAME_MODE_TRAITS.local, { seat: "wire-assigned" });

function followActingSeat(): void {
  const seat = useGameStore.getState().gameState?.derived?.unique_authorized_submitter ?? 0;
  if (useMultiplayerStore.getState().activePlayerId !== seat) {
    useMultiplayerStore.setState({ activePlayerId: seat });
  }
}
useGameStore.subscribe(followActingSeat);
useMultiplayerStore.subscribe(followActingSeat);
```

`vite.phase.config.mts` (l'estensione `.mts` è necessaria). Si esegue da `<phase>/client`.

```ts
import path from "node:path";
import upstream from "<phase>/client/vite.config";

const CLIENT = "<phase>/client"; // percorso assoluto
const OURS = "<progetto>/src/adapters/phase/simulator"; // percorso assoluto
const ENTRY = `${CLIENT}/src/main.tsx`;
const flat = (p: any): any[] => (Array.isArray(p) ? p.flatMap(flat) : p ? [p] : []);

export default async (env: any) => {
  const config: any = await (typeof upstream === "function" ? (upstream as any)(env) : upstream);
  const upstreamEngine = config.resolve?.alias?.["@wasm/engine"];
  if (!upstreamEngine) throw new Error("phase.rs non usa più l'alias @wasm/engine");
  config.resolve.alias = {
    ...config.resolve.alias,
    "@wasm/engine": path.join(OURS, "engine.ts"),
    "@wasm/engine-upstream": upstreamEngine,
    "@phase": path.join(CLIENT, "src"),
  };

  let entries = 0;
  config.plugins = [
    {
      name: "arbiter:no-service-worker",
      enforce: "pre",
      resolveId: (id: string) => (id === "virtual:pwa-register" ? "\0no-sw" : null),
      load: (id: string) =>
        id === "\0no-sw" ? "export const registerSW = () => async () => {};" : null,
    },
    {
      name: "arbiter:hot-seat",
      enforce: "pre",
      transform(code: string, id: string) {
        if (id !== ENTRY) return null;
        entries++;
        return { code: `${code}\nimport ${JSON.stringify(path.join(OURS, "seat.ts"))};\n`, map: null };
      },
      buildEnd(error?: Error) {
        if (!error && entries !== 1) throw new Error("Punto di ingresso di phase.rs non trovato");
      },
    },
    ...flat(await Promise.all(flat(config.plugins))).filter(
      (p) => !/compress|vite-plugin-pwa/i.test(p.name ?? ""),
    ),
  ];

  config.base = "/phase/";
  config.build = { ...config.build, outDir: "<uscita>", emptyOutDir: true, reportCompressedSize: false };
  return config;
};
```

`config.js`, servito come `/phase/config.js` al posto di quello di phase.rs

```js
window.__PHASE_CONFIG__ = {};
{
  const target = new URLSearchParams(location.search).get("open");
  if (target) history.replaceState(null, "", target);
}
```
