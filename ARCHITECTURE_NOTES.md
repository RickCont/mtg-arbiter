# Note di architettura: integrazione con phase.rs

Come l'app si collega a phase.rs, con i punti di contatto esatti e ciò che è stato provato. Scritte per la Milestone 0 di [PLAN.md](PLAN.md) e aggiornate fino alla 5, con lo studio di fattibilità della 6 (sezione 14).

I percorsi di codice sono relativi alla radice di phase.rs al commit `022f748` (23/12/2026); i numeri di riga valgono solo per quel commit. "Hot-seat" indica una partita in cui una sola persona gioca tutti i posti dallo stesso schermo. I posti sono P1-P6 nell'app e 0-5 nel motore.

## 1. In breve

- **Non serve nessuna patch a phase.rs.** Bastano la sua configurazione di build e codice nostro attorno.
- **Il board si costruisce con i comandi di debug**, in un'istanza del motore nostra che si chiude subito dopo. Lo stato esportato arriva alla UI come se fosse una partita salvata.
- **Se il board va corretto, l'app dice quale carta o quale giocatore**, e perché (sezione 5.6). La partita si apre solo se corrisponde al Builder.
- **La UI di phase.rs è una build separata**, compilata da GitHub Actions (sezione 10) e mostrata in un iframe servito dalla stessa origine sotto `/phase/`.
- **L'hot-seat si ottiene con due moduli nostri** (meno di cento righe), inseriti dalla nostra configurazione di build. La vista segue sempre chi deve agire, e l'app ne mostra il nome.
- **Il motore riceve solo le carte della partita** (sezione 6.8): quelle del board e quelle che i loro effetti possono portare in gioco. Pochi KB al posto di 140 MB di file, scaricati una volta per carta.
- **La zona Stack e la fase Declare Blockers non si possono impostare direttamente** (sezione 5.4): il piano le esclude dalla prima versione del Builder.

## 2. Cosa è stato provato

| Prova | Dove | Giocatori |
|---|---|---|
| Avvio Commander, uscita dal mulligan, giro completo di priorità | motore | 2, 3, 4, 5, 6 |
| Scenario della Milestone 3: istantaneo di P1, counter di un altro giocatore, tutti passano, lo stack si risolve | UI, input reale | 2, 4, 5, 6 |
| Scenario costruito in un Web Worker del browser e consegnato all'iframe | browser | 4, 5 |
| Un attaccante per ogni avversario, con blocchi decisi dal posto di ciascun difensore | UI, input reale (5 solo nel motore) | 4, 5 |
| Ritorno al Builder con stato conservato e secondo avvio | UI, input reale | 2, 4, 5, 6 |
| Undo, anche con una carta che contiene il numero fragile della sezione 5.3 | UI, input reale | 4 |
| Tassa e danni da comandante già accumulati | motore (i danni anche nella UI) | 4 |
| Stato con magie in pila o attaccanti dichiarati, esportato e ricaricato | motore | 5 |
| Type-check dei nostri moduli insieme al client di phase.rs | `tsc` | - |
| Tutte le 29.302 carte dell'indice create con `CreateCard`: nessuna rifiutata | motore | 2 |
| 677 comandanti sul Battlefield, compresi tutti quelli con layout speciali: nessun errore | motore | 6 |
| Board casuali (circa 48 carte l'uno, con punti vita, tassa e danni da comandante a caso), costruiti, riaperti e giocati per un passaggio: 351 di fila senza guasti, dopo aver corretto i difetti trovati così | motore | da 2 a 6 |
| Uscite dalla partita (menu, concessione, fine partita, rivincita): tutte riportano al Builder | UI, input reale | 2, 4 |
| Strumenti Sandbox di phase.rs usati dal posto di P2 | UI, input reale | 4 |
| Percorso completo sulla build di produzione, con la partita ricaricata a metà | browser | 5 |
| App aperta da un indirizzo senza https, come da un telefono sulla rete di casa | browser | 4 |
| Partita senza immagini, con Scryfall irraggiungibile: le carte mostrano nome e valori | browser | 4 |
| Installazione da zero seguendo [INSTALL.md](INSTALL.md) | macOS | - |

Condizioni: Chrome headless su un Mac M2 con 8 GB, dati carte pubblicati il 23/12/2026 (36.409 voci). Le prime nove prove sono nate con la Milestone 0, con il motore prodotto dalla CI di phase.rs per lo stesso commit (profilo di test `wasm-e2e`, 165 MB); le altre della Milestone 3, con il motore di release al commit `cc0b2f5`.

Le prove essenziali sono automatiche e usano il motore di release:

| Test | Cosa controlla |
|---|---|
| `tests/phase/scenario.test.ts` | Ogni board arriva nel motore com'era, oppure viene rifiutato con il motivo giusto |
| `tests/phase/contract.test.ts` | Chi deve agire, che cosa vede, e i file della build |
| `tests/phase/ports.test.ts` | I contratti di `ScenarioLoader` e `SimulatorView`, sull'adapter vero e su quello finto usato dai test della UI |
| `tests/phase/smoke.test.ts` | Lo scenario della Milestone 3 con 4 e 5 giocatori: composto nel Builder, giocato a tocchi nella UI, ritrovato intatto e riavviato con una modifica |

**Non provato:**

- telefoni reali e Safari/iOS (memoria, audio, bordi dello schermo);
- i token;
- gli effetti delle singole carte: che il motore crei una carta non garantisce che la giochi bene in ogni situazione.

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
   |  phaseScenarioLoader
   v
scenarioPlan.ts: traduttore puro -> piano, cioè la lista ordinata dei comandi
   v
scenarioWorker.ts: Web Worker con il motore WASM
   cardShards.ts: scarica solo i file delle carte della partita (sezione 6.8)
   scenarioBuilder.ts: avvio partita -> comandi del piano -> controllo -> esportazione
   |  JSON (0,5-1,7 MB) e le carte usate, oppure quelle da correggere; poi il worker si chiude
   v
handoff.ts: IndexedDB "phase-game-state", chiave "phase-game:<id>", e preferenze
simulator/gameCards.ts: IndexedDB "mtg-arbiter-game-cards", le carte della partita
   |  phaseSimulatorView: crea l'iframe
   v
/phase/index.html?open=/game/<id>?mode=local&players=N
   config.js nostro imposta l'indirizzo -> parte il client di phase.rs
   engine.ts e seat.ts: chi chiede i file completi delle carte riceve quelli della partita
   |  seat.ts: postMessage con chi deve agire, e all'uscita dalla partita
   v
Striscia a sinistra della partita: "Agisce P3" e "Modifica board"
```

I file nominati sono in `src/adapters/phase`.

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

### 5.2 Sequenza

La esegue `scenarioBuilder.ts`:

1. `initialize_game` con un mazzo fittizio per posto, nella forma `{player, opponent, ai_decks: [...]}`. Ogni mazzo è `{main_deck: ["Wastes", ... 99 volte], commander: ["Nome"]}`; con due comandanti le carte del mazzo sono 98. Wastes è legale con qualunque comandante. Chi non ha un comandante parte con uno provvisorio, tolto subito dopo con `RemoveObject`. Il seed va passato: senza, il motore usa sempre lo stesso.
2. `SetPhase PreCombatMain` con il giocatore attivo: salta il mulligan.
3. Rimettere nella libreria le 7 carte iniziali di ogni giocatore (`MoveToZone`). Restano 99 carte a testa: nessuno perde per libreria vuota.
4. `SetPriorityPassingMode {mode: "FullControl"}` per ogni giocatore, dal suo posto. La UI lo imposta solo per P1: gli altri, se non hanno risposte utili, verrebbero saltati quando qualcuno usa "Resolve All".
5. Eseguire il piano. Prima si creano le carte, nell'ordine di inserimento, così il motore assegna timestamp progressivi; l'id del nuovo oggetto è il valore di `next_object_id` prima di `CreateCard`. Poi lo stato delle carte e i segnalini.
6. Riscrivere lo stato con ciò che manca, cioè la prima parte della tabella sotto: esportarlo, modificarlo, poi `clear_game_state` e `import_game_state`.
7. `RunStateBasedActions`, rispondendo alle domande che ne nascono. Un comandante resta nel cimitero o in esilio, se è lì che è stato messo. Per il resto va bene la prima risposta possibile: una battaglia è protetta dal primo avversario, e gli effetti che scattano si tolgono al punto 9.
8. Controllare che ogni carta sia nella zona scelta e che la partita non sia finita. Altrimenti il board va corretto (sezione 5.6).
9. Riscrivere lo stato una seconda volta, per togliere le tracce della preparazione: è la seconda parte della tabella.
10. `SetInfiniteMana` per chi ha il mana infinito nel Builder, tranne chi è già fuori dalla partita (sezione 5.8).
11. Arrivare alla fase scelta (sezione 5.4) ed esportare.

| Campo scritto nello stato | Perché |
|---|---|
| **Ciò che manca** | |
| `players[].life` | Con `SetLife` la differenza risulterebbe persa o guadagnata in questo turno, e a 0 il giocatore uscirebbe a board incompleto |
| `commander_cast_count`, `commander_damage` | Tassa e danni da comandante (sezione 5.5) |
| `turn_number`, `players[].turns_taken` | La partita è al quinto turno di ciascuno. Nei primi il motore applica regole che un board già sviluppato non si aspetta: per esempio in due giocatori salta il Draw del turno 1 |
| `debug_permitted` | Gli strumenti Sandbox della UI funzionano da ogni posto, non solo da P1 |
| `objects[].room_unlocks.left_unlocked` | Le stanze di Duskmourn nascono con le porte chiuse e senza nome: si apre quella che dà il nome alla carta |
| **Le tracce da togliere** | |
| `stack`, `stack_trigger_firings` | Effetti scattati durante la preparazione, per esempio all'uscita di un giocatore già a 0 punti vita |
| Tutti i campi `*_this_turn` | Le carte che li leggono, per esempio quelle con Spectacle o Bloodthirst, devono trovare un turno in cui non è ancora successo niente. Da Main 1 in poi chi ha il turno risulta però aver pescato la sua carta |

### 5.3 Comandi di debug

Forma: `{type: "Debug", data: {type: <comando>, data: {...}}}`. Definizione: `crates/engine/src/types/actions.rs:1289`, tipi TypeScript in `client/src/adapter/types.ts:3971`.

In una partita locale li può inviare solo il posto 0, anche per gli oggetti altrui, a meno di elencare gli altri posti in `debug_permitted` (sezione 5.2). Le alternative non vanno bene: `GrantDebugPermission` viene rifiutato in una partita locale, e `allow_debug_actions: true` nel formato fa comparire un avviso fisso sopra il tavolo.

| Cosa | Comando e dati |
|---|---|
| Creare una carta | `CreateCard {card_name, owner, zone, run_etb: false}` |
| Spostare | `MoveToZone {object_id, to_zone, simulate: false}` |
| TAP | `SetTapped {object_id, tapped}` |
| Debolezza da evocazione | `SetSummoningSickness {object_id, sick}` |
| Segnalini | `ModifyCounters {object_id, counter_type: "P1P1" o "loyalty", delta}` |
| Punti vita | `SetLife {player_id, life}`, che il loader non usa (sezione 5.2) |
| Controllore diverso dal proprietario | `SetController {object_id, controller}` |
| Aure ed equipaggiamenti | `Attach {object_id, target: {type: "Object", data: <id>}}` |
| Carta trasformata | `SetFaceState {object_id, transformed: true}` |
| Mana infinito | `SetInfiniteMana {player_id, enabled}` |
| Fase e giocatore attivo | `SetPhase {phase, active_player}` |
| Applicare le azioni di stato | `RunStateBasedActions` |

Trappole:

- Una creatura appena creata ha la debolezza da evocazione. Il default del piano è l'opposto, quindi va sempre inviato `sick: false`.
- `CreateCard` ignora `attach_to`: dopo la creazione serve `Attach`.
- I planeswalker entrano già con la fedeltà stampata: `delta` è la differenza rispetto a quella. Togliendo tutti i segnalini il motore tiene comunque la fedeltà stampata, quindi il Builder non scende sotto 1.
- L'errore per una carta sconosciuta non ne riporta il nome: per questo ogni comando del piano ricorda la sua carta.
- `CreateCard` accetta anche istantanei e Aure sul Battlefield: li toglie `RunStateBasedActions`.
- `SetPhase` svuota la pila ma non `stack_trigger_firings`. Se ne resta uno, il motore non rilegge più lo stato.
- **Un numero dello stato si rovina passando per JavaScript.** 17 carte (per esempio Yuna, Grand Summoner) contengono l'id 18446744073709551615, che per il motore vuol dire "oggetto ancora da stabilire". `JSON.parse` e `JSON.stringify` lo arrotondano a 18446744073709552000, e il motore rifiuta lo stato. `repairState` (`simulator/stateJson.ts`) lo rimette a posto ogni volta che uno stato torna al motore, anche dentro la UI: phase.rs ha lo stesso difetto con le proprie partite salvate.

### 5.4 Fasi, stack e combattimento

`SetPhase` svuota la pila, azzera il combattimento e non fa scattare gli effetti "all'inizio di". Per farli scattare si imposta lo step precedente e si fanno passare tutti. I permanenti TAPpati restano tali.

| Fase scelta nel Builder | Cosa fa il loader |
|---|---|
| Upkeep | `SetPhase Untap`, poi tutti passano: i trigger sono in pila |
| Draw | `SetPhase Upkeep`, poi tutti passano. La carta fittizia pescata torna nella libreria, perché la mano è già quella voluta |
| Main 1, Main 2 | `SetPhase PreCombatMain` o `PostCombatMain` |
| Declare Attackers | `SetPhase BeginCombat`, poi tutti passano: il motore chiede gli attaccanti. Se nessuna creatura può attaccare salta il combattimento, e il board va corretto |
| Declare Blockers | Solo dopo una dichiarazione vera di attaccanti |
| End Step | `SetPhase PostCombatMain`, poi tutti passano: i trigger sono in pila |

Impostare direttamente `DeclareAttackers` o `DeclareBlockers` è inutile: dà priorità senza chiedere nessuna dichiarazione. Allo stesso modo `CreateCard` nella zona Stack crea una carta che non è una magia in pila.

Partire con la pila o il combattimento già in corso sarebbe comunque possibile: il loader eseguirebbe le azioni vere (`CastSpell`, `ChooseTarget`, `DeclareAttackers`) prima di esportare. Servono però bersagli e scelte che il Builder oggi non raccoglie.

### 5.5 Comandante

- **Scelta:** si dichiara nel mazzo all'avvio, anche due con Partner.
- **Zona:** con `MoveToZone`. Se finisce nel cimitero o in esilio, il motore chiede se riportarlo nella zona di comando. Prima della consegna il loader invia `RunStateBasedActions` e risponde con `DecideOptionalEffect {accept: false}`.
- **Tassa:** `state.commander_cast_count = {"<id oggetto>": <lanci precedenti>}`. Con 2 lanci Krenko passa da 2 a 6 mana generici.
- **Danni:** `state.commander_damage = [{player, commander: <id oggetto>, damage}]`. A 21 il giocatore perde.
- **Comandante che il formato non accetta:** il board va corretto. Aggirare il controllo sarebbe possibile (comandante provvisorio, poi `is_commander: true` sulla carta voluta nello stato esportato), ma il resto del motore dà per scontato un comandante legale.
- **Senza un comandante** un giocatore non ha identità di colore: Command Tower e carte simili non gli danno mana.

### 5.6 Board da correggere

Il loader fallisce con `ScenarioError`, che elenca i problemi e la carta o il giocatore di ciascuno. L'app li mostra e resta nel Builder. Arrivano da quattro controlli:

| Quando | Che cosa trova |
|---|---|
| Nel traduttore, prima del motore | Tassa o danni di un comandante non ancora scelto |
| `initialize_game` risponde `{error: true, reasons: [...]}` | Comandanti non leggendari, banditi, o due che non possono stare insieme. Il prefisso indica il posto: `Player deck:` è P1, `AI opponent deck:` è P2, `AI player 2 deck:` è P3 e così via |
| `CreateCard` rifiutato | Carte che il motore non conosce |
| Dopo `RunStateBasedActions` e l'arrivo nella fase | Carte che le regole toglierebbero subito (Aure, istantanei, creature con costituzione 0, planeswalker con fedeltà 0), due copie della stessa leggenda, partita già finita, giocatore attivo già eliminato, fase che verrebbe saltata, carte che un effetto sposterebbe prima di arrivarci |

Tutto il resto (una risposta imprevista, il motore che si blocca) è un errore di phase.rs o nostro: l'app lo mostra con un altro titolo e il testo originale.

### 5.7 Limiti

- Le Aure e gli Equipaggiamenti non si possono assegnare dal Builder. Le prime vanno messe in mano e lanciate; gli altri entrano staccati.
- Le carte che entrano con segnalini o con una scelta (per esempio un colore, o un tipo di creatura) partono senza, perché gli effetti di ingresso non scattano. I segnalini +1/+1 e la fedeltà si danno nel Builder; per il resto ci sono gli strumenti Sandbox di phase.rs, dal menu della partita.
- Le carte a due facce entrano con quella davanti.
- Una battaglia è sempre protetta dal primo avversario di chi la controlla.

### 5.8 Mana infinito

Il pulsante ∞ accanto ai punti vita di un giocatore evita di mettere le terre. Il loader invia `SetInfiniteMana` per ultimo, prima di arrivare alla fase: il motore riempie la riserva del giocatore con i sei tipi di mana dopo ogni azione, e per lui non la svuota a fine step. Lo stato lo conserva in `debug_infinite_mana` e `unbounded_resources`, quindi arriva alla UI e sopravvive al ricaricamento. In partita si spegne e si riaccende dagli strumenti Sandbox di phase.rs.

Le terre messe sul board funzionano come sempre. Vanno messe, e il mana infinito spento, quando conta il mana speso: Converge, Sunburst, Adamant, "se è stato speso mana di un Treasure", e le carte che contano le terre TAPpate per mana.

Dal Builder si salva in `Player.infiniteMana`; i board salvati prima (versione 2) si rileggono con il mana infinito spento.

## 6. SimulatorView: mostrare la UI di phase.rs

### 6.1 Build

La nostra configurazione Vite (`src/adapters/phase/simulator/vite.config.mts`) importa quella di phase.rs e la modifica in memoria:

| Modifica | Motivo |
|---|---|
| `base: "/phase/"` | La UI vive accanto alla nostra app |
| Via il plugin PWA e la registrazione del service worker | Non deve interferire con la nostra PWA |
| Via la compressione | Inutile per la build locale |
| Alias `@wasm/engine` verso il nostro modulo | Hot-seat (6.3) |
| Un `import` in più in coda a `client/src/main.tsx` | Hot-seat (6.3) |

Il workflow imposta le variabili previste da phase.rs per i percorsi (`CARD_DATA_URL`, `DATA_BASE_URL`, `ENGINE_WASM_URL`) e aggiunge alla build:

- `/phase/engine/`: il motore WASM con il suo file JavaScript. La UI e il nostro worker usano lo stesso file WASM, quindi si scarica una volta sola.
- `/phase/card-data.json`: le regole delle carte.
- `/phase/scryfall-data.json` e `/phase/scryfall-token-images.json`: indici delle immagini. Contengono solo gli indirizzi: le immagini si scaricano da scryfall.io durante la partita, quindi serve la rete. Senza indici le carte mostrano solo il nome.
- `/audio/` e `/logo.webp`: nella radice del sito e non sotto `/phase/`, perché phase.rs li chiede con percorsi assoluti.

Altre richieste danno 404 senza conseguenze sulla partita: `/feeds/*.json`, `/phase/decks.json`.

### 6.2 Consegna dello stato

1. `saveGame` scrive lo stato (oggetto, non stringa) in IndexedDB: database e store `phase-game-state`, chiave `phase-game:<id>` (`client/src/services/gamePersistenceStore.ts:9`, `client/src/constants/storage.ts:43`). Prima svuota lo store: ogni partita pesa circa 1 MB e si gioca solo l'ultima.
2. `preparePreferences` imposta le preferenze in `localStorage["phase-preferences"]`, nella forma `{state: {...}, version: 43}`: `priorityPassingMode: "FullControl"` e, a `true`, `dismissedFlowHelpNudge`, `dismissedSandboxToolsNudge` e `dismissedReportCardNudge`, che spengono i suggerimenti iniziali. Quello che l'utente ha scelto nelle impostazioni di phase.rs resta.
3. `phaseSimulatorView` crea l'iframe con `/phase/index.html?open=<indirizzo codificato>`.
4. `config.js` viene caricato prima del client e phase.rs prevede che chi lo ospita lo sostituisca (`client/index.html:50`). Il nostro legge `open` e imposta `/game/<id>?mode=local&players=N`.

L'id è nuovo a ogni avvio e nasce dall'orologio: `crypto.randomUUID` manca sulle pagine senza https, come quelle di `npm run dev` aperte da un telefono sulla rete di casa.

Dopo un errore grave phase.rs propone di ricaricare la pagina, ma all'indirizzo `/game/<id>` il server dà la nostra app. La vista se ne accorge e riapre la partita, che riprende dall'ultima azione.

L'app e phase.rs condividono localStorage e IndexedDB: le nostre chiavi devono avere un prefisso diverso da `phase`.

### 6.3 Hot-seat

phase.rs ha una modalità `local` senza AI, ma la sua UI legge sempre la partita dal posto 0: al primo passaggio di priorità resta bloccata su P2. Due moduli nostri, in `src/adapters/phase/simulator/`, risolvono il problema:

- `engine.ts` prende il posto di `@wasm/engine` e fa sì che stato e azioni legali letti dalla UI siano quelli di chi deve agire. Ripara anche gli stati che la UI fa rileggere al motore, all'apertura e con l'Undo (sezione 5.3);
- `seat.ts` mantiene aggiornato il posto locale negli store della UI, dà a tutti i nomi P1-P6 del Builder e avvisa l'app che ospita la partita (6.4). Spegne anche le animazioni (6.9).

Chi deve agire lo dice il motore, nel campo `derived.unique_authorized_submitter` (`crates/engine/src/game/derived_views.rs:1766`). È stato provato con priorità, bersagli, attacchi e blocchi.

Limiti:

- Quando più giocatori devono decidere insieme il motore non ne indica uno solo, e la vista resta su P1. Succede soltanto nel mulligan, che il loader salta.
- Questa build serve solo per l'hot-seat: non va usata per giocare contro l'AI.
- Ogni aggiornamento della vista costa una lettura in più dello stato, circa 15-20 ms su questo Mac.

### 6.4 Indicare chi agisce

La UI chiama "You" chiunque stia agendo, e una partita locale non dà un nome agli altri. `seat.ts` sostituisce la traduzione di `player.you` con il nome del posto e riempie `playerNames`.

A ogni cambio manda all'app un messaggio con `postMessage` (`simulator/messages.ts`): `phase:acting` con il posto, o `null` a partita finita, e `phase:exited` quando si lascia la partita. `phaseSimulatorView` ascolta solo quelli del proprio iframe.

L'app mostra chi agisce in una striscia larga 60 px a sinistra della partita, con il pulsante "Modifica board". Sta di fianco e non sopra perché a 844x390 phase.rs occupa tutti i bordi: in alto al centro, per esempio, mostra le istruzioni durante la scelta dei bersagli. A 844x390 con 4 giocatori e a 750x340 con 6 la striscia non toglie nulla alla UI.

### 6.5 Ritorno al Builder

Basta rimuovere l'iframe: il Builder resta montato e conserva il suo stato. Succede con "Modifica board" e con ogni uscita di phase.rs: menu principale, concessione, fine partita e rivincita portano tutte a un indirizzo diverso da quello della partita, e `seat.ts` lo segnala.

### 6.6 Limiti della UI di phase.rs

- **L'Undo non funziona con la pila piena.** Registra solo passaggi, attacchi, blocchi e abilità attivate a pila vuota (`client/src/constants/game.ts:20`). Per riprovare una risposta si ricarica lo scenario.
- Con Full Control i pulsanti "Resolve all" e "End turn" si fermano subito: è una regola del motore.
- Un tocco dato a un pulsante mentre la sua scritta sta cambiando viene ignorato di proposito (`client/src/components/board/useCornerPressGuard.ts`): non è un difetto, basta ripeterlo. Lo smoke test fa lo stesso.
- Sotto i 1024 px la mano si gioca toccandola, poi scegliendo la carta nel pannello che si apre.
- Si vede il board di un avversario alla volta. Con 5-6 giocatori il pannello della pila copre l'ultimo avversario, ma si può ridurre o spostare.
- Le carte in mano sporgono dal fondo della colonna del tavolo, che ha `overflow: hidden`. Il tap di Playwright su un elemento prima lo porta in vista, e così fa scorrere quella colonna di 35-40 px: la mano a tutto schermo che si apre ha l'intestazione e il pulsante di chiusura fuori dallo schermo. Un dito non fa scorrere niente, quindi non serve correggere la UI; i test toccano un punto preciso, con `page.touchscreen.tap`.

### 6.7 Tempi e memoria

Misure su questo Mac, sull'app completa servita da Vite: 4 giocatori, 48 carte diverse in gioco, Chrome di Playwright con lo schermo di un telefono. La memoria è quella del processo della pagina (che contiene anche l'iframe e i worker), al picco; a vuoto è già 0,33 GB. La costruzione va dal tocco su **Avvia simulazione** all'iframe, il tavolo dall'iframe alla prima immagine sul tavolo.

| Carte date al motore | Costruzione | Tavolo | Memoria, costruzione | Memoria, partita |
|---|---|---|---|---|
| Tutte, nel worker e nell'iframe | 5,0 s | 2,2 s | 1,57 GB | 1,87 GB |
| Solo quelle in gioco (sezione 6.8) | 0,8 s | 1,1-1,6 s | 1,1-1,17 GB | 1,5-1,8 GB |

La memoria della partita varia molto da una misura all'altra: macOS non toglie subito al processo la memoria che il worker della costruzione ha liberato chiudendosi. Il tempo e la memoria della costruzione invece sono stabili.

Cosa pesa adesso:

| Contenuto | File | Compresso | Note |
|---|---|---|---|
| Motore WASM (`engine_wasm_bg.wasm`) | 58 MB | 13,8 MB | 50 MB sono codice. Ogni istanza, una nel worker della costruzione e una in quello della partita, porta la pagina a circa 0,8 GB in più: è il motore a pesare, non più le carte |
| Dati di tutte le carte (`card-shards/`) | 136 MB | 24,5 MB | il telefono li tiene tutti, compressi; a una partita, per 48 carte, ne servono 2,6 MB (sezione 6.8) |
| Indice per la ricerca (`cards.json`) | 2,7 MB | | |
| Regole e immagini di tutte le carte | 142 MB | 13,5 MB | non si scaricano più |

Sul telefono una prima partita scaricava e teneva circa 80 MB (il motore e il resto della UI di phase.rs, la musica, l'indice, i file delle carte), contro i circa 250 MB di prima. Ora l'app scarica tutto all'installazione (sezione 11): circa 74 MB, e 136 MB sul telefono. La RAM non cambia: i file stanno nella memoria del telefono, e il motore riceve sempre solo le carte della partita.

**Sul telefono.** Galaxy S23 (Snapdragon 8 Gen 2, 8 GB, 1,6 GB disponibili all'inizio della prova), Samsung Internet 31, app installata e servita da `npm run phone`, stesso board; misure di `npm run phone:profile` ([PROFILING.md](PROFILING.md)). La memoria è quella del processo dell'app, al picco.

| | Costruzione | Tavolo | Memoria, costruzione | Memoria, partita | A partita ferma |
|---|---|---|---|---|---|
| Galaxy S23 | 1,3-1,8 s | 1,7-2,6 s | 0,4-0,56 GB | 0,54-0,62 GB | 0,5-0,54 GB |

A partita ferma Android conta 465 MB a carico dell'app. Di questi, lo heap JavaScript della pagina e dell'iframe (uno solo, sono nello stesso processo) è di 54 MB e la memoria lineare del motore WASM di 47 MB: il resto, circa 350 MB, è soprattutto il codice del motore compilato dal browser, che cresce con la dimensione del file (sezione sopra). Il worker della costruzione si chiude e la sua memoria torna al sistema prima della partita.

**Batteria.** Con la grafica di phase.rs come viene, una partita in cui nessuno tocca niente tiene occupati circa un core del telefono (il processo grafico del browser al 61-66%, quello dell'app al 36-41%) e la GPU al 17-28%: lo sfondo del campo di battaglia è una scena 3D (three.js) disegnata a ogni fotogramma, e quattro animazioni CSS pulsano senza fine (luce del turno, bordo e pulsante della priorità). Il Builder fermo non consuma nulla.

| Partita ferma, 20 s | GPU | CPU, processo grafico | CPU, app |
|---|---|---|---|
| Grafica come viene | 28% | 66% | 41% |
| Effetti al minimo (`vfxQuality: "minimal"`) | 17% | 61% | 36% |
| Meno animazioni (`prefers-reduced-motion`) | 0% | sotto lo 0,5% | 2,5% |
| Meno animazioni e musica spenta | 0% | sotto lo 0,5% | 2,0% |
| Build attuale, senza opzioni (sezione 6.9) | 0% | sotto lo 0,5% | 2,4-2,8% |

L'ultima riga è misurata dopo la sezione 6.9, su un indirizzo nuovo. Nelle prime due partite su quell'indirizzo il processo dell'app è arrivato a 0,82 e 0,7 GB durante la costruzione e a 1,1 e 0,85 GB al tavolo; dalla terza è tornato a 0,33 e 0,54 GB, come prima. La prima partita scarica anche il motore attraverso il tunnel: la costruzione ha richiesto 28,8 s.

Gli effetti al minimo fermano solo lo sfondo 3D. La richiesta di meno animazioni, che phase.rs rispetta sia nel JavaScript sia nel CSS, ferma anche le pulsazioni e porta il consumo a quasi zero. La musica pesa poco. Da qui la scelta della sezione 6.9: meno animazioni sempre, musica spenta ed effetti al minimo all'inizio.

**Il picco con Chromium 158 e successivi.** Alla prima partita il browser compila il motore e ne ottimizza le funzioni più usate: è questo a far salire la memoria. Il codice ottimizzato va nella cache del browser, e dalla seconda partita il picco non c'è più. Da Chromium 158 questo si è rotto. Misure del 24/12/2026 sull'S23, stessa build, stesso indirizzo e stesso service worker; la memoria è quella del processo della pagina:

| Browser | Prima partita: costruzione, tavolo, picco | Partite successive |
|---|---|---|
| Samsung Internet 31 (Chromium 148) | 3,3 s, 3,8 s, 1,47 GB | 1,1-1,3 s, 1,4-1,7 s, 0,57-0,60 GB |
| Chrome 159 | 3,6 s, 3,7 s, 1,17 GB | 2,0-2,2 s, 2,4-3,2 s, 1,4-1,5 GB |
| Chrome 159, con il rimedio qui sotto | 3,8 s, 3,6 s, 1,27 GB | 1,7-1,9 s, 1,4-1,7 s, 0,69 GB, poi 0,51-0,59 |

- **Causa.** V8 salva il codice più volte, a mano a mano che lo ottimizza, e ogni salvataggio dovrebbe sostituire il precedente. Per i file dati dal service worker, da Chromium 158 il canale di scrittura si consuma al primo uso (`ServiceWorkerCachedMetadataSender::Send`, in `cached_metadata_handler.cc`) e i salvataggi successivi si perdono. Il codice è ancora così nel ramo principale di Chromium.
- **Non passa da solo.** La costruzione torna veloce dopo cinque o sei partite, il picco no: dopo 22 era ancora di 1,2-1,4 GB. Una funzione del motore, da sola, richiede più di 3 secondi di ottimizzazione e finisce sempre dopo il primo salvataggio, quindi si ricompila a ogni partita, due volte insieme: per il motore che costruisce e per quello del tavolo.
- **Chi riguarda.** Oggi Chrome. Samsung Internet dovrebbe averlo quando passerà a Chromium 158 o successivo.
- **Rimedio provato, non ancora nell'app.** Il service worker prende il solo `engine_wasm_bg.wasm` con `fetch(request, { cache: "force-cache" })`, cioè dalla cache HTTP del browser, e usa la propria copia se non ci riesce. Il salvataggio passa così dall'altra strada, che funziona. Provato anche senza rete; se il browser ha svuotato la cache HTTP la partita parte lo stesso, con il picco. Manca la prova attraverso il tunnel di `npm run phone`.

**Il motore.** Il file è già compilato per occupare poco (`opt-level = 'z'`, LTO, un'unità di compilazione) e ottimizzato con `wasm-opt -Oz` da `scripts/build-wasm.sh` di phase.rs, che la nostra build su GitHub Actions esegue con binaryen installato: una seconda passata toglie lo 0,13%. Contiene anche l'IA e gli avversari LLM, che la nostra app non usa. Togliendo dal file le funzioni che esporta per loro e scartando il codice che resta irraggiungibile, si risparmiano 0,39 MB senza LLM e 1,0 MB (1,7%) senza IA né LLM: la stima è prudente, perché il codice raggiungibile solo dalla tabella delle funzioni indirette resta. Non vale una build modificata di phase.rs. La memoria del motore è quindi un costo dovuto alla sua dimensione, cioè alle regole di decine di migliaia di carte.

### 6.8 Solo le carte della partita

`card-data.json` (102 MB) e `scryfall-data.json` (40 MB) contengono tutte le carte di Magic. Il motore e la UI di phase.rs li leggerebbero interi a ogni partita: è la parte più grande dello spazio sul telefono e del picco di memoria (sezione 6.7). Ricevono invece solo le carte della partita.

**Divisione.** All'avvio di Vite, come per l'indice della sezione 7, `scripts/phase/card-shards.ts` divide i due file in `public/card-shards/`: un file per le prime tre cifre dell'oracle id, 4096 in tutto (anche quelli di nessuna carta, vuoti), di circa 33 KB e 6 KB compressi con gzip. Gli stessi file stanno, uno dopo l'altro, in 16 pacchetti di circa 1,5 MB, uno per la prima cifra, che il service worker scarica all'installazione dell'app (sezione 11); `packs.json` dice dove sta ciascuno. In circa tre secondi.

I file hanno estensione `.jsonz`, non `.json.gz`: Vite, come altri server, darebbe un `.gz` come JSON con `Content-Encoding: gzip`, e il browser lo decomprimerebbe da solo. Il worker li decomprime con `DecompressionStream`, solo quelli della partita. Per ogni oracle id un file contiene:

- tutte le voci di `card-data.json` con quell'oracle id: le facce, comprese quelle che il motore tiene sotto chiavi nascoste (`nome [oracle id]`, per esempio le metà di un meld);
- tutte le voci di `scryfall-data.json` della carta, con le loro chiavi (oracle id, nome, nome della prima faccia);
- gli oracle id delle carte che nomina, cioè quelle che il motore deve avere per poterla giocare: il risultato di un meld, le carte evocate (Conjure) o copiate per nome, le opzioni di una scelta di nomi (Garth One-Eye), uno spellbook. Si cercano nei campi `name`, `result`, `options` e `spellbook`, tranne le quantità (`{"type": "Variable", "name": "X"}`).

`common.json` contiene i gruppi di Wastes e del comandante provvisorio, che servono a costruire ogni partita (sezione 5.2), e le immagini che non sono di nessuna carta del motore, quasi tutte di token: 0,7 MB.

Di ogni carta si tolgono le legalità degli altri formati e `metadata.source_printing_ids`, che usa solo uno strumento di phase.rs. Le rulings restano: la UI le mostra nell'anteprima. Dei campi di `scryfall-data.json` non si toglie niente: phase.rs scarta il file intero se una voce non li ha tutti (`isScryfallDataEntry`, `client/src/services/scryfall.ts:186`).

**Ricomposizione.** Il worker che costruisce la partita scarica il file comune e quelli delle carte del board, poi quelli delle carte che nominano, fino in fondo (`gameCards` in `cardShards.ts`). Con quattro carte di prova bastano 16 file: 34 KB di regole e 0,7 MB di immagini. Una carta che phase.rs non conosce non ha un file, e il motore la rifiuta come prima (sezione 5.6). Nei dati delle carte c'è anche il numero della sezione 5.3: `repairState` lo ripara.

**Consegna alla UI.** phaseScenarioLoader salva i due file ridotti in IndexedDB (`mtg-arbiter-game-cards`) insieme alla partita. Nella build della UI, `simulator/gameCards.ts` risponde con quelli a ogni richiesta di `/phase/card-data.json` e `/phase/scryfall-data.json`: nel worker del motore lo attiva `engine.ts`, nella pagina `seat.ts`. Se IndexedDB non ha niente, arrivano i file completi.

**Controlli.** `tests/phase/shards.test.ts` mette in partita, a gruppi di mille, tutte le carte dell'indice, con tutti i dati, e chiede al motore quali carte gli servirebbero (`build_ai_card_subset`, la stessa funzione con cui phase.rs prepara un database ridotto per i worker della sua AI). Nessuna manca tra quelle dei file: se phase.rs cambiasse il modo in cui una carta ne nomina un'altra, il test lo direbbe a `npm run update:phase`. Dura circa 35 secondi. Tutti i test del motore (sezione 2) costruiscono le partite con le sole carte che l'app gli darebbe, e lo smoke test controlla che la UI non scarichi i file completi.

Limiti:

- "scegli il nome di una carta" senza un elenco stampato (Pithing Needle, Meddling Mage) propone solo le carte caricate: il motore ricava i nomi dal database (`state.all_card_names`, `crates/engine/src/game/printed_cards.rs:1937`).

### 6.9 Animazioni e musica

Per la batteria (sezione 6.7) la UI di phase.rs gira sempre come su un dispositivo che chiede meno animazioni. Lo fa `simulator/motion.ts`, chiamato da `seat.ts` prima che la UI disegni:

- `window.matchMedia` risponde come se `prefers-reduced-motion` fosse `reduce`: lo leggono framer-motion, lo sfondo 3D e una trentina di componenti;
- nei fogli di stile, anche quelli caricati dopo, le regole `@media (prefers-reduced-motion: reduce)` valgono sempre e quelle `no-preference` mai.

Le carte si spostano senza volare, i danni compaiono senza effetti, e niente si muove quando nessuno agisce. Non si può riaccendere dall'app: se servisse, basterebbe non chiamare `reduceMotion`.

La prima volta su un indirizzo, `seat.ts` mette anche la musica spenta e gli effetti al minimo nelle preferenze di phase.rs, e lo ricorda in `mtg-arbiter:phase-defaults`. Chi li vuole li riaccende nelle impostazioni di phase.rs, che le conservano. Lo smoke test controlla tutte e quattro le cose.

## 7. CardCatalog: carte supportate

`scripts/phase/card-index.ts` genera `public/cards.json` nella build in uso, partendo da due file prodotti da `scripts/gen-card-data.sh`:

- `coverage-data.json`, nella radice della build: `cards[].card_name` e `cards[].supported`;
- `card-data.json`, in `public/phase/`: nome, costo, tipi, fedeltà, `scryfall_oracle_id`, `printings`.

Lo fa all'avvio di Vite o dei test, se l'indice manca o se è cambiato il codice che lo genera: circa un secondo, in un processo a parte perché leggere i dati occupa quasi 1 GB di memoria. Dopo un aggiornamento di phase.rs non serve quindi nessun passaggio in più, e `tests/phase/catalog.test.ts` controlla l'indice nuovo prima che la versione venga adottata.

Regole (`src/adapters/phase/cardIndex.ts`):

- unire i due file sul nome in minuscolo;
- scartare le chiavi di `card-data.json` che terminano con un id tra parentesi quadre: sono facce di altre carte con lo stesso nome;
- scartare le facce secondarie (`face_index` maggiore di 0);
- scartare Plane, Phenomenon, Scheme e Conspiracy, che in una partita Commander non esistono, e le voci senza tipi: gradi, avatar e fogli di adesivi.

Restano 29.302 carte, di cui 28.540 legali in Commander: 2,7 MB, 1,1 MB compressi. `supported` significa che il motore riconosce tutto il testo della carta, non che ogni interazione sia stata provata.

L'ordine è per numero di ristampe (`printings`), dalla carta più diffusa: nei dati di phase.rs è il miglior indizio di quanto una carta sia giocata, e la ricerca (`src/domain/cardSearch.ts`) lo usa insieme alla somiglianza del nome. Lo usa anche il riconoscimento dei nomi letti in una foto (sezione 12). Il motore offre anche `search_cards_js`, ma impiega 50-80 ms a ricerca, richiede tutti i dati carte in memoria e non distingue le carte non supportate.

I token non sono in `card-data.json`. Il motore ne ha un catalogo, che si legge con `list_token_presets_js` (`crates/engine-wasm/src/lib.rs:5582`), e li crea con il comando di debug `CreateToken` (`crates/engine/src/types/actions.rs:1494`). Nessuno dei due è stato ancora provato.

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

A ogni aggiornamento li controllano la compilazione e i test di `npm run update:phase`:

| Punto di contatto | Dove | Come ci si accorge di un cambiamento |
|---|---|---|
| Funzioni del motore | `crates/engine-wasm/src/lib.rs` | type-check, `scenario.test.ts` |
| Comandi di debug e domande in `waiting_for` | `crates/engine/src/types/actions.rs:1289` | `scenario.test.ts` |
| Campi scritti nello stato (sezione 5.2) | `crates/engine/src/types/game_state.rs` | `scenario.test.ts` |
| Id 18446744073709551615 dentro le carte, e funzioni che rileggono uno stato | `client/src/adapter/engine-worker.ts` | type-check, `scenario.test.ts` e smoke test, che usano Yuna |
| Testo dei rifiuti dei mazzi, da cui si ricava il posto e il motivo | risposta di `initialize_game` | `scenario.test.ts` |
| `derived.unique_authorized_submitter` | `crates/engine/src/game/derived_views.rs:1766` | contract test |
| Alias `@wasm/engine` | `client/vite.config.ts:364` | la build si ferma con un errore |
| Ingresso `src/main.tsx` | `client/index.html:51` | la build si ferma con un errore |
| `GAME_MODE_TRAITS`, `useGameStore` | `client/src/stores/gameStore.ts:139` | type-check |
| `activePlayerId`, `playerNames` | `client/src/stores/multiplayerStore.ts:1751` | type-check, smoke test |
| Traduzione `player.you` | `client/src/i18n/locales/*/game.json` | smoke test |
| Indirizzo che cambia uscendo dalla partita | `client/src/App.tsx` | `ports.test.ts` |
| Partite salvate in IndexedDB | `client/src/services/gamePersistenceStore.ts:9` | smoke test |
| Indirizzo `/game/:id?mode=local&players=N` | `client/src/App.tsx:156`, `client/src/pages/GamePage.tsx:368` | smoke test |
| `config.js` | `client/index.html:50` | smoke test |
| Preferenze, comprese `musicMuted` e `vfxQuality` | `client/src/stores/preferencesStore.ts:994` | type-check, smoke test |
| `prefers-reduced-motion` letto con `matchMedia` e in `@media` | `client/src/index.css`, `client/src/components/board/ArenaBackground.tsx` | smoke test |
| Attributi `data-player-hud*` | `client/src/components/board/PlayerArea.tsx:773`, `client/src/components/hud/PlayerHud.tsx:271` | smoke test |
| Attributi `data-action-button-panel`, `data-hand-card`, `data-hand-drawer-state` | `client/src/components/board/ActionButton.tsx:708`, `client/src/components/hand/MobileHandDrawer.tsx:114` | smoke test, `mobile.test.ts` |
| `coverage-data.json`, `card-data.json` | `scripts/gen-card-data.sh` | contract test, `tests/phase/catalog.test.ts` |

## 10. Build e aggiornamento

I comandi sono descritti nel [README](README.md). Le scelte che contano:

- **Compila GitHub Actions** (`.github/workflows/phase-build.yml`), con motore, dati carte e UI dallo stesso commit: con uno schema diverso il caricamento dei dati fallisce. phase.rs pubblica il motore di ogni release, ma non il file JavaScript che gli corrisponde in una forma riutilizzabile; gli artifact della sua CI contengono entrambi, ma scadono dopo un giorno.
- **Gli strumenti seguono phase.rs.** Rust, wasm-bindgen, Binaryen e pnpm sono installati nelle versioni indicate dai suoi file, quindi un aggiornamento non richiede modifiche nostre.
- **Una build è identificata da due valori**: il commit di phase.rs e l'impronta dei nostri file che ne fanno parte (`scripts/phase/inputs.sh`). `src/adapters/phase/version.json` registra quelli in uso.
- **Tempi**, scaricamento e test compresi: 25-35 minuti per un commit nuovo, circa 5 se cambiano solo i nostri file, perché motore e dati carte restano in cache. Ci finiscono appena compilati, quindi un errore in un passaggio successivo non costringe a ricompilarli. La cache vale per il ramo che l'ha creata, o per tutti se è `main`, e scade dopo 7 giorni senza uso. Una volta la macchina di GitHub si è bloccata ed è stata fermata al limite di 60 minuti: in quel caso basta ripetere il comando.
- **Gli artifact restano su GitHub 90 giorni.** Dopo, `npm run setup:phase` ricompila lo stesso commit.

Contenuto di una build, in `.phase/<commit>-<impronta>/` (fuori da git):

| Percorso | Contenuto |
|---|---|
| `public/phase/`, `public/audio/` | Ciò che si serve al browser (sezione 6.1). `public` è la cartella pubblica di Vite, quindi non serve un server nostro |
| `public/cards.json` | Indice delle carte per la ricerca, generato sul computer (sezione 7) |
| `public/card-shards/` | Dati delle carte divisi in 4096 file, generati sul computer (sezione 6.8) |
| `coverage-data.json` | Carte supportate, da cui nasce l'indice |
| `build.json` | Commit, data e impronta |

## 11. PWA e telefono

La cartella `public` di Vite è la build di phase.rs, quindi manifest, icone e service worker stanno in `static/`. Il plugin `scripts/pwa/plugin.ts` li serve con `npm run dev` e li aggiunge alla build alla radice del sito; nel service worker scrive l'elenco dei file di quella build. Le icone le disegna `scripts/pwa/icons.ts` da un unico SVG.

| Cosa | Dove | Come |
|---|---|---|
| Pagine (`/`, `/phase/index.html`) | Rete, poi cache | Sempre l'ultima versione quando c'è rete. Senza rete, o se al posto del server risponde un errore (5xx), l'ultima scaricata; un indirizzo mai visto, come `/game/...` di una partita ricaricata, è la nostra app, come sul server |
| File dell'app (JS, CSS, icone, lettore delle foto) | Cache `app-<impronta>` | Tutti, all'installazione. Quelli con l'impronta nel nome (`/assets/`) si copiano dalla build precedente, se c'erano |
| Build di phase.rs (`/phase/`, effetti sonori, logo) | Cache `phase-<build>` | All'installazione, tranne i dati completi delle carte, il draft (18 MB) e la musica (41 MB). Cambiando build si scaricano di nuovo |
| Carte (`/cards.json`, `/card-shards/`) | Cache `cards-<impronta>` | All'installazione, i 16 pacchetti, divisi nei 4097 file e tenuti compressi. L'impronta è quella dei file preparati sul computer, che possono cambiare senza che cambi la build di phase.rs |
| Immagini delle carte (Scryfall), musica a pezzi | Nessuna | Ci pensa la cache del browser |

L'installazione del service worker finisce solo quando ha tutto: circa 136 MB, 74 trasferiti con la compressione di Cloudflare. Se si interrompe, quello che è arrivato resta, e alla prossima apertura con il computer acceso riprende dal resto. Mentre scarica dice alle pagine a che punto è (`src/adapters/pwa/serviceWorkerCopy.ts`). Alla prima apertura, quando sul dispositivo non c'è ancora nessuna copia, l'app resta coperta da una barra con la percentuale finché non ha finito, e se il download si interrompe lo dice e offre Riprova (`src/ui/FirstDownload.tsx`). Gli aggiornamenti si scaricano senza fermarla: fino alla fine resta in uso la copia precedente. La pagina chiede al browser di non togliere i dati del sito quando manca spazio (`navigator.storage.persist`).

Vite risponde con `Vary: Origin`, e la pagina chiede script e CSS con `Origin`, che il service worker non manda quando scarica: le ricerche nella cache ignorano `Vary`, altrimenti non troverebbero i file scaricati all'installazione.

All'attivazione il service worker cancella le cache delle altre build. phase.rs ha un suo service worker, che la nostra build toglie (sezione 6.1): due service worker sullo stesso sito si contenderebbero le pagine.

Il service worker si registra solo nella build: `npm run dev` non lo usa, e i test del browser girano lì. `tests/pwa/pwa.test.ts` prova la build vera con `vite preview`: Chrome la considera installabile (`Page.getInstallabilityErrors`, in un profilo normale: in incognito non installa niente) e, appena installata, senza aver mai giocato, a server spento gioca un board di carte mai usate e legge una foto. Anche quando al posto del server risponde una pagina d'errore: è ciò che fa l'indirizzo di `npm run phone` a comando fermo, con lo stato 530 di Cloudflare. Dentro Vitest `NODE_ENV` vale `test`, e la build non sarebbe di produzione: il test lo imposta a `production` per la durata della build.

Installare la PWA e usare il service worker richiedono https, o `localhost`. Dal telefono, sulla rete di casa, l'app è in http: si usa, ma non si installa. `npm run phone` costruisce l'app, la serve con `vite preview` e la pubblica con un tunnel temporaneo di Cloudflare (`cloudflared tunnel --url`), che dà un indirizzo https a caso. Mai il server di sviluppo: chiunque avesse l'indirizzo leggerebbe i file del computer. Provato con Chrome nelle dimensioni di un telefono: installabile, service worker attivo, prima partita pronta in 35 secondi, con `card-data.json` compresso da Cloudflare (da 97 a 16 MB). Ogni avvio dà un indirizzo nuovo, quindi per il telefono un'altra app, con un altro board salvato.

Nella UI di phase.rs, a 844x390, 915x412 e 750x340 e con 4 e 5 giocatori, i pulsanti della partita e la mano a tutto schermo stanno sullo schermo, abbastanza grandi e scoperti (`tests/phase/mobile.test.ts`). Non sono serviti override CSS né patch.

In verticale il Builder è largo circa 550 px: su un telefono il browser allarga la pagina oltre lo schermo, e un elemento fisso in basso finisce fuori vista. L'avviso "Ruota il telefono in orizzontale" sta quindi in alto a sinistra. iOS ignora l'orientamento del manifest, Android lo rispetta solo nell'app installata.

## 12. Carte da una foto

La Milestone 5 era da preparare soltanto; è stata fatta su richiesta, il 23-24/12/2026. Il pulsante con la fotocamera ("Da una foto"), accanto al campo di ricerca, apre la fotocamera o la galleria. Le carte trovate si controllano in un elenco e quelle scelte vanno nel pool, come quelle cercate per nome. Se prima si è toccata una zona, come per le carte cercate, vanno direttamente lì. La foto non lascia il telefono.

| Parte | Dove | Cosa fa |
|---|---|---|
| Porta `PhotoReader` | `src/ports/PhotoReader.ts` | Dalla foto alle righe di testo, ognuna con la fiducia di chi l'ha letta e il riquadro in cui sta. Si può interrompere e dice a che punto è |
| Adapter PaddleOCR | `src/adapters/ocr` | Un worker per ogni foto, chiuso alla fine per liberare la memoria. [paddleocr](https://www.npmjs.com/package/paddleocr) (MIT) prepara le immagini e interpreta i risultati, [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) (MIT) esegue i modelli in WebAssembly |
| Modelli | `src/adapters/ocr/models` | PP-OCRv6 tiny per trovare le righe (1,8 MB) e leggerle (4,5 MB), PP-LCNet per le righe capovolte (1 MB): Apache 2.0, provenienza nel README della cartella |
| Riconoscimento dei nomi | `src/domain/cardRecognition.ts` | Dalle righe alle carte (`CardCandidate[]`), con `CardCatalog.recognize` |
| UI | `src/ui/PhotoScan.tsx`, `src/ui/Camera.tsx` | La fotocamera dentro l'app o una foto dalla galleria, la lettura con avanzamento e Annulla, poi l'elenco da controllare |

Modelli e motore WebAssembly (14,8 MB), circa 22 MB, il service worker li scarica all'installazione con gli altri file dell'app. `tests/pwa/pwa.test.ts` legge una foto anche a server spento. onnxruntime gira su un solo thread: per usarne di più servirebbe l'isolamento cross-origin (intestazioni COOP e COEP), da provare con tutto ciò che la pagina carica da altri siti, come le immagini delle carte da Scryfall.

### 12.1 Scattare

All'inizio la foto si sceglieva con `<input type="file">`, che su Android apre l'app Fotocamera. Sull'S23, il 24/12/2026, a volte dopo lo scatto non succedeva niente. Il registro di Android (`adb logcat`) ha mostrato perché: con la Fotocamera Samsung in primo piano, lmkd ha chiuso Samsung Internet, che era in secondo piano, per liberare memoria ("low watermark is breached and swap is low"). Al ritorno l'app è ripartita da capo, senza la foto.

Ora la fotocamera sta dentro l'app (`getUserMedia`, fotocamera posteriore, fino a 4096x3072): l'app non va mai in secondo piano. Scatta chiede la foto al sensore con `ImageCapture.takePhoto`, di solito più grande dell'anteprima; se manca, o se la foto esce ruotata rispetto all'anteprima (il lettore raddrizza le righe capovolte, non quelle di traverso), vale un fotogramma dell'anteprima. Lo stream si ferma appena si scatta o si chiude il riquadro. Senza permesso o senza fotocamera il riquadro lo dice, e resta Dalla galleria.

Anche la galleria manda l'app in secondo piano. Prima di aprirla l'app lascia un segno nel `sessionStorage` della scheda, che resta anche se Android la chiude: se la pagina riparte con il segno, di meno di 10 minuti, dice che la foto non è arrivata e perché. Il segno si toglie quando la foto arriva o la scelta si annulla. I test usano la fotocamera finta di Chrome (`--use-fake-device-for-media-stream`).

### 12.2 Leggere

Il lettore vede la foto fino a 4096 pixel sul lato lungo: le foto dei telefoni, di solito 4032x3024, restano intere. Le righe si cercano in una copia ridotta a 3200 pixel, poi si leggono sulla foto intera. Ridurre la foto prima costa caro: in una foto di un tavolo ripreso da seduti (4000x2662) i nomi sono alti una ventina di pixel, e le righe trovate passano da 50 a foto intera a 10 a 2048 pixel e a una sola a 1600. Cercandole a 2560 pixel se ne trovano 16 in 1,1 secondi, a 3200 28 in 1,7, a foto intera 50 in 2,9 (su questo Mac). Il modello small legge un po' meglio del tiny ma è 3-5 volte più lento: su un telefono conta di più il tempo.

Il lettore conosce anche il cinese: gli si chiede di usare solo i caratteri delle carte in inglese, altrimenti nelle macchie vede ideogrammi. Le righe capovolte, come quelle delle carte degli avversari, le raddrizza il terzo modello.

### 12.3 Riconoscere i nomi

Una foto contiene molto più dei nomi: tipi, regole, testo di colore, illustratori, numeri. Una riga vale come carta solo se è il nome di una carta e poco altro, come il titolo in cima a ogni carta; ogni riga così è una carta, quindi due copie sono due righe. Il confronto ignora maiuscole, spazi, punteggiatura e accenti ("Sigilof Sleep" è Sigil of Sleep, "Lim-Dul's Vault" è Lim-Dûl's Vault) e accetta lettere sbagliate in proporzione alla lunghezza: nessuna fino a 4 lettere, poi una ogni tre lettere in più, fino a 5. I nomi da confrontare lettera per lettera si scelgono prima tra quelli che hanno con la riga molti gruppi di tre lettere in comune: le righe di una foto si riconoscono in meno di 25 ms, più circa 60 la prima volta, per preparare l'indice (su questo Mac).

Regole nate dalle foto di prova, ognuna contro un errore visto:

- accanto al nome si accettano una lettera prima (il bordo, un simbolo) e una dopo, o fino a tre se sono il costo di mana; più lettere fanno una frase delle regole che comincia con il nome: "Juggernaut attacks each combat";
- una riga con più parole del nome, più una, è una frase che lo contiene o gli somiglia: "counter on it" non è Counterpoint;
- un nome coperto, come in un ventaglio di carte in mano, vale se se ne vede almeno metà, e almeno la prima parola e due lettere della seguente: "Divine Ve" è Divine Verdict, "Creature" non è Creature Guy;
- nei nomi fino a 7 lettere basta una lettera in meno per fare un'altra parola: "the en" non è The End;
- la riga del tipo delle creature fino al 1997, "Summon Wall", non è Summon: Ixion; "Swamp" accanto a "Basic Land —" è il tipo della terra, non il nome.

La fiducia di ogni carta è quella di chi ha letto la riga, ridotta da errori, lettere in più e parti coperte. Si moltiplica per 0,4 se il nome è anche una parola delle regole (Vigilance, Flash), e per 0,6 se la riga comincia in minuscolo: è un pezzo di frase ("topple t"). Da 0,75 in su la carta è già scelta (`SURE`); sotto ha un punto interrogativo, e la sceglie chi guarda la foto.

### 12.4 Prove

I test usano una foto disegnata dal test stesso (`tests/phase/table.ts`): un tavolo grande come una foto del telefono, con carte dritte, storte e una capovolta, tipi e regole al loro posto. Il lettore vero vi trova tutte le carte e, tra le incerte, solo Vigilance, scritta nelle regole di Serra Angel. Lettura in 2,9 secondi su questo Mac.

Le foto vere, cercate online, sono servite a regolare il riconoscimento e non sono nel repository: 27 foto di partite da Wikimedia Commons e da Flickr (attraverso Openverse), con licenze diverse. Le più usate sono [Magic The Gathering players](https://commons.wikimedia.org/wiki/File:Magic_The_Gathering_players.JPG) (U.S. Air Force, pubblico dominio) e [Magic the Gathering Commander battlefield example](https://commons.wikimedia.org/wiki/File:Magic_the_Gathering_Commander_battlefield_example.jpg) (Pitbark, CC BY 4.0). Sulle righe lette in quelle foto, cercate a piena risoluzione, le regole sopra danno:

- 32 carte sopra la soglia, tutte giuste: titoli letti bene o quasi ("luggernaut", "Eotic Orchard", "Baprazzan Raider");
- 10 sotto, di cui 3 giuste (un nome coperto, uno letto a metà, uno con due errori) e 7 sbagliate: parole delle regole e pezzi di frasi;
- molte carte non trovate: quasi tutte le foto di Flickr sono larghe 1024 pixel, e i nomi vi sono alti pochi pixel. Nella foto del Commander battlefield, 2254x2639, si trovano due delle otto terre messe a ventaglio, Ardbert e, incerta, Y'shtola; non i token, che nel catalogo non ci sono.

Nell'app, su questo Mac, una foto si legge in 2-5 secondi. Sull'S23 (24/12/2026), con la foto del tavolo dei test (4032x3024, 25 righe) e la stessa lettura dell'app in un worker della sua scheda:

| Parte | Tempo |
|---|---|
| Caricare i modelli dalla cache | 0,25 s |
| Preparare il lettore (motore WebAssembly e sessioni) | 1,05 s |
| Cercare le righe, a 3200 pixel | 4,3-4,9 s |
| Leggerle e raddrizzarle | 1,1 s |

Quasi tutto il tempo è la ricerca delle righe, che cresce col quadrato del lato. La GPU, con WebGPU, non si può usare: Samsung Internet 31 la offre (Adreno 740, anche `shader-f16`), ma con onnxruntime 1.31.1 il modello delle righe si ferma ("Invalid ShaderModule Conv2dMM", con entrambe le disposizioni dei dati), con 1.22.0 gira in 2,7 s ma non trova nessuna riga, con 1.20.1 ne trova una. Nemmeno WebGL conviene: va adattato il modello (`HardSigmoid` ed `Erf` riscritti con operazioni semplici, forma dell'immagine fissa, `Resize` da "nearest" a "linear"), e allora a 1280 pixel cerca le righe in 2,7-4,2 s contro 0,8-1,0 s del processore; a 3200 pixel la pagina si blocca. Più thread si sono misurati in una pagina di prova isolata (COOP e COEP), servita dal computer come `localhost` attraverso il cavo (`adb reverse`), con gli stessi file e la stessa foto. Ogni riga è una lettura in un worker nuovo, come nell'app, poi una seconda con il lettore già pronto:

| Thread | Preparare | Cercare le righe | Leggerle | Totale della lettura |
|---|---|---|---|---|
| 1, come oggi | 1,3 s | 3,9-4,5 s | 1,0 s | 4,9-5,5 s |
| 2 | 1,1 s | 3,4-3,5 s | 0,9 s | 4,3-4,4 s |
| 3 | 1,1 s | 2,8 s | 0,7-0,9 s | 3,5-3,6 s |
| 4 | 0,8 s | 2,5-3,3 s | 0,6-1,0 s | 3,1-4,0 s |
| 6 | 0,8 s | 5,4-5,6 s | 2,0-2,6 s | 7,4-8,2 s |

Con 3-4 thread una foto passa da 6,2-6,8 a 4,0-5,1 secondi; con 6 peggiora, perché i core lenti dell'S23 rallentano gli altri. Le altre leve: il lettore tenuto pronto tra una foto e l'altra (1 s in meno dalla seconda), un lato più piccolo per la ricerca delle righe (a 2560 pixel circa il 36% in meno, ma si perdono titoli piccoli). Per ora la lettura resta su un solo thread del processore.

### 12.5 Limiti

- Si riconoscono solo i nomi inglesi: il catalogo di phase.rs non ha quelli stampati in altre lingue. Le carte in italiano non si trovano.
- I token non sono nel catalogo (sezione 7): le loro righe non diventano carte.
- Servono nomi leggibili: carte vicine, luce senza riflessi. Le carte lontane, dall'altra parte del tavolo, di solito non si leggono.
- Tempi e memoria su un telefono sono da misurare: una foto da 4032x3024 occupa circa 50 MB, la copia in cui si cercano le righe almeno altri 90.

## 13. Effetti sulle milestone successive

**Milestone 1 e 2** (già recepite nel piano)

- Declare Blockers non è nel selettore di fase: servirebbero nel Builder gli attaccanti e i giocatori attaccati.
- Lo Stack non è una zona di destinazione: la magia si mette in mano e si lancia nella simulazione. Per averla già in pila il Builder dovrebbe chiedere bersagli e modalità.

**Milestone 3** (completata)

- Scelto Full Control: ogni posto passa a mano. Standard sarebbe più rapido ma con passaggi automatici, il contrario del controllo manuale chiesto dal piano.
- Del `BoardState` non fanno parte del board da simulare `pool` (carte ancora senza una zona) e `benched` (giocatori usciti abbassandone il numero).

**Milestone 4** (manca la prova su un telefono vero)

- Provare la memoria su un telefono reale, con la procedura di [PROFILING.md](PROFILING.md). Il motore riceve già solo le carte della partita (sezione 6.8); sul Mac ora pesa soprattutto il motore stesso (sezione 6.7).
- Librerie più corte (20 carte invece di 99) dimezzerebbero il tempo di ogni lettura dello stato, da 14 a 6 ms su questo Mac. Il formato pretende però mazzi da 100, quindi le carte in più andrebbero tolte dopo l'avvio.
- Installare la PWA richiede https: `npm run dev` aperto dal telefono sulla rete di casa non basta, per questo c'è `npm run phone` (sezione 11).

**Milestone 5** (fatta in anticipo, da provare su un telefono vero)

- Misurata la lettura sul telefono (sezione 12.4): 3-4 thread la accorciano di circa un terzo, ma servono COOP e COEP, e per ora si resta su uno; la GPU sull'S23 oggi dà errori (WebGPU) o è più lenta del processore (WebGL). Se legge male, provare il modello small.
- Per le carte in italiano servirebbero i nomi stampati nelle altre lingue, che i dati di phase.rs non hanno: andrebbero presi da Scryfall, che li ha per ogni stampa.
- Per i token servirebbe il catalogo del motore (sezione 7).

## 14. App Android nativa

Milestone 6. L'app è nella cartella `android` e si installa con `npm run android` (INSTALL.md, sezione 4). Le misure sono del 24/12/2026, su un Galaxy S23 con WebView 159: alcune vengono dall'app, altre dalle app di prova con cui si è scelta la strada. Che cosa è provato e che cosa no è nella sezione 14.6.

### 14.1 In breve

- **Funziona, e il motore non è stato toccato.** La parte nativa è il guscio, la fotocamera e la lettura delle foto. Builder e tavolo restano le pagine di oggi, dentro una WebView.
- **Il motore si importa com'è: in WASM.** Fa così anche phase.rs nella sua app Android: `client/src-tauri/src/mobile_compat.rs` risponde "piattaforma non supportata" a chi chiede il motore nativo.
- **Compilarlo per Android si può**, e dà le stesse risposte del WASM. Per cominciare non serve (sezione 14.3).
- **ML Kit prende il posto di PaddleOCR**: dà gli stessi dati (testo, fiducia e riquadro di ogni riga) e l'app legge una foto in 4-5 secondi, contro i 6,2-6,8 della pagina. Sui tavoli veri trova le stesse carte o di più (sezione 14.4).
- **Il picco di memoria ha una causa e un rimedio**: non dipende dalla WebView ma da un difetto di Chromium 158 e successivi (sezione 6.7). Con i file serviti da un server HTTP dentro l'app il picco scende da 1,2-1,4 a 0,53 GB.

### 14.2 Struttura

```
android/ (Kotlin)
   Schermata unica, orizzontale
     WebView  <- file dentro l'APK, da un server HTTP nell'app, su localhost
        Builder (la nostra app) -> worker con il motore WASM -> iframe con il tavolo di phase.rs
     Fotocamera: CameraX -> ML Kit -> righe di testo
        |  messaggio alla pagina: TextLine[]
        v
     CardCatalog.recognize -> elenco da controllare -> zona o pool   (come oggi)
```

| Parte | Oggi | App Android |
|---|---|---|
| `src/domain`, `src/ui`, `src/adapters/phase` | | Gli stessi file, tranne il punto in cui la UI apre la fotocamera |
| Avvio (`src/main.tsx`) | Collega gli adapter del browser | Lo stesso file: se trova la fotocamera dell'app la collega, e non registra il service worker |
| Lettura delle foto | PaddleOCR in un worker | ML Kit |
| Fotocamera | `getUserMedia` in `Camera.tsx` | CameraX, dietro la porta `CardCamera`, che restituisce le righe lette. Se manca, la UI usa `Camera.tsx` |
| Galleria | `<input type="file">` | Selettore di foto di Android |
| File dell'app senza rete | Service worker | Sono nell'APK, dati alla WebView da un piccolo server HTTP nell'app. Il service worker non serve (vedi sotto) |
| Board salvato | `localStorage` dell'indirizzo | `localStorage` della WebView, a un indirizzo che non cambia mai |

Che cosa si guadagna: niente tunnel né computer acceso per installare; nessun primo download di 74 MB; il board non si perde più a ogni nuovo indirizzo di `npm run phone`; una lettura delle foto più veloce (sezione 14.4).

I file in `android/app/src/main/java/app/arbiter`:

- `MainActivity.kt`: la schermata, la WebView e la sua cache, il tasto indietro, il canale con la pagina.
- `LocalServer.kt`: il server HTTP. Ascolta solo dentro il telefono, risponde solo all'indirizzo `localhost:28417` e dà solo i file dell'APK. È l'unica parte con test suoi (`LocalServerTest.kt`).
- `CameraPanel.kt`: anteprima, scatto, galleria, attesa.
- `PhotoText.kt`: la lettura con ML Kit, che restituisce i `TextLine` del dominio.

Il canale è un oggetto `arbiterAndroid` che l'app dà alla pagina, solo al suo indirizzo. La pagina manda `"camera"`; l'app risponde una volta con le righe, "chiusa" o un errore (`src/adapters/android/androidCamera.ts`). La foto non passa mai dalla pagina.

Gradle prende i file da `dist`, senza quelli che nell'app non servono: service worker, PaddleOCR, dati completi delle carte, draft e musica. Il motore va nell'APK già compresso, e il server lo manda così: un file può occupare al massimo un ottavo della cache, 40 MB su 320, e non compresso ne pesa 58.

**Da dove arrivano i file.** Un guscio minimo con la build di produzione nell'APK (WebView 159) apre il Builder, costruisce la partita nel worker e mostra il tavolo. Conta molto da dove arrivano i file, perché decide se il motore compilato resta in cache (sezione 6.7):

| Da dove arrivano i file | Costruzione | Tavolo | Picco al tavolo |
|---|---|---|---|
| Dall'APK, con `shouldInterceptRequest` | 2,9-3,3 s | 3,9-4,6 s | 1,0-1,2 GB, a ogni partita |
| Dal service worker | 1,2-1,4 s dopo cinque o sei partite | 2,1-2,8 s | 1,2-1,7 GB, a ogni partita |
| Da un server HTTP su localhost, con la cache a 320 MB | 1,3-1,9 s dalla seconda partita | 1,5-2,8 s dalla seconda | 1,2-1,4 GB alla prima, 0,57-0,77 alla seconda, 0,53-0,56 alla terza |

- La scelta è l'ultima: tempi e memoria diventano quelli di Samsung Internet. I file passati con `shouldInterceptRequest` non entrano nella cache HTTP, e senza quella il codice compilato non si conserva.
- La cache della WebView è di 20 MB, troppo pochi: l'app la porta a 320 con `HttpCache.setQuotaBytes` (androidx.webkit 1.17). Nella prova da un'installazione pulita il limite nuovo è servito dopo un riavvio dell'app.
- L'indirizzo deve restare sempre lo stesso, porta compresa, perché da lui dipende il board salvato.
- Dopo un aggiornamento l'app svuota la cache, perché gli stessi indirizzi danno file diversi.

**L'app vera, con il server al suo interno.** Quattro partite di fila con 48 carte, a cache vuota:

| Partita | Costruzione | Tavolo | Picco al tavolo |
|---|---|---|---|
| Prima | 3,0 s | 4,1 s | 1455 MB |
| Seconda | 1,3 s | 1,8 s | 511 MB |
| Terza | 1,3 s | 1,6 s | 536 MB |
| Quarta | 1,2 s | 1,5 s | 522 MB |

- I tempi della seconda vengono da un altro giro, perché durante il primo il telefono serviva per altro e la pagina era in pausa.
- Chiudendo e riaprendo l'app i tempi restano quelli buoni: 1,2-1,4 e 1,6-1,9 secondi. Solo la prima partita dopo un'installazione o un aggiornamento è lenta e arriva a 1,4 GB.
- A partita ferma la memoria è 0,4-0,5 GB. La CPU, in percentuale di un core, è al 10% per il processo dell'app e al 7% per la pagina, contro il 2,4-2,8% misurato in Samsung Internet: la causa non è nota, e conta per la batteria. In secondo piano la pagina si ferma.

Se Android chiude il processo della WebView per liberare memoria, l'app se ne accorge (`onRenderProcessGone`) e riapre la pagina: provato facendola terminare a partita aperta. Torna il Builder con il board salvato; la partita in corso si perde.

I board salvati nella PWA non passano da soli all'app: sono sotto un altro indirizzo.

Alternative scartate:

- **Riscrivere tutto in Compose.** Il Builder si potrebbe; il tavolo no: la UI di phase.rs è di circa 136.000 righe di file `.tsx` e cambia di continuo. Rifarne anche solo una parte vuol dire perdere l'aggiornamento con un comando.
- **Tauri**, che phase.rs usa per la sua app: aggiunge Rust alla build senza portare il motore nativo, e il codice per ML Kit andrebbe scritto comunque in Kotlin.

### 14.3 Importare il motore Rust

| Strada | Che cosa comporta | Giudizio |
|---|---|---|
| **A. WASM nella WebView** | Niente: è la build di oggi, copiata nell'APK | Scelta per la 6.2 |
| **B. Libreria nativa solo per costruire la partita** | Un nostro crate, più `scenarioBuilder.ts` da riscrivere o da collegare. Il tavolo carica comunque il WASM: due motori nell'app | Accorcia solo la costruzione, di 1-2 secondi. Non conviene |
| **C. Libreria nativa anche per il tavolo** | Come B, più un ponte per il worker di phase.rs, che importa 69 funzioni del motore e si aspetta risposte immediate | Non serve per il picco, che si toglie con la cache. Resta la strada che può ridurre di più la memoria a partita ferma |

**Prova.** Un crate di prova con le otto funzioni della sezione 5.1 compila per Android senza toccare phase.rs. Gli si sono date le 124 chiamate con cui l'app costruisce un board di 46 carte e quattro giocatori:

- **Risposte**: 118 su 124 identiche a quelle del WASM, sia sul Mac sia sull'S23. Le altre 6 sono esportazioni della partita e differiscono solo negli identificativi della sessione, che il crate di prova non imposta.
- **Tempo**: 0,55-0,62 secondi sull'S23. Sul Mac nativo e WASM impiegano lo stesso tempo (0,22-0,24): il motore nativo non calcola più in fretta, evita di caricare e compilare 58 MB di WASM.
- **Memoria**: 76 MB al picco sull'S23, con le sole carte della partita.
- **Dimensione**: la libreria è di 78 MB, 33 compressa, contro i 18 del WASM.

Dei circa 465 MB di una partita ferma, circa 350 sono soprattutto il codice del motore compilato dal browser (sezione 6.7): è ciò che C potrebbe togliere. Quanto tolga davvero non è misurato.

Se si arriva a B o C, si fa così:

1. **Un crate nostro**, per esempio `android/engine`, che dipende da `vendor/phase/crates/engine`. Quel crate non usa wasm-bindgen; `crates/engine-wasm` invece non si può riusare: produce solo un `cdylib`, e le sue funzioni prendono e restituiscono valori JavaScript, che fuori dal WASM fanno terminare il programma. Vanno riscritte le otto della sezione 5.1, con JSON in ingresso e in uscita. Come i crate di phase.rs, il nostro deve dichiarare `#![recursion_limit = "512"]`, altrimenti non compila. Non si modifica niente in `vendor/phase`.
2. **Il ponte con Kotlin**: poche funzioni, tutte di testo, quindi basta il crate `jni`. UniFFI genera il codice Kotlin da solo, ma aggiunge una dipendenza e un passaggio alla build: ha senso se le funzioni diventano molte.
3. **La compilazione**: `cargo ndk -t arm64-v8a build --release`, con il risultato in `jniLibs/`. Serve il Rust nightly indicato da `vendor/phase/rust-toolchain.toml`, perché il manifest di phase.rs usa una funzione sperimentale di cargo. NDK 28 o successivo, che allinea le librerie alle pagine da 16 KB richieste da Google Play (verificato con la r28c).
4. **Tre attenzioni**: il motore va chiamato da un thread con 16 MB di stack, come vuole phase.rs (`.cargo/config.toml`); il profilo di release di phase.rs ha `panic = "abort"`, che in una libreria chiuderebbe l'app intera, quindi serve `unwind`; lo stato è di un solo thread per volta.
5. **Meglio su GitHub Actions**: su questo Mac il crate `engine`, ottimizzato, occupa circa 5 GB di RAM per 4-6 minuti, e NDK e file intermedi quasi 5 GB di disco.

### 14.4 ML Kit

Libreria `com.google.mlkit:text-recognition:16.0.1`, con il modello dentro l'app: funziona subito e senza rete. La documentazione parla di circa 4 MB; la sola libreria nativa ne occupa 11, non compressa. L'altra versione (0,26 MB) scarica il modello da Google Play Services, e finché non è arrivato non trova niente. Richiede Android 6 (API 23).

| `TextLine` (`src/domain/cardRecognition.ts`) | `Text.Line` di ML Kit |
|---|---|
| `text` | `getText()` |
| `confidence`, da 0 a 1 | `getConfidence()`, da 0 a 1 |
| `box` | `getBoundingBox()`, in pixel della foto |

**Prova sull'S23.** Carte trovate con sicurezza dal nostro riconoscimento dei nomi, a partire dalle righe di ML Kit e da quelle di PaddleOCR:

| Foto | PaddleOCR | ML Kit, foto intera | ML Kit, riquadri da 960 pixel |
|---|---|---|---|
| 40 carte disegnate, metà capovolte | 39 | 38, in 0,60 s | 39, in 3,1 s |
| Le stesse, da più lontano | 39 | 39, in 0,62 s | 39, in 1,9 s |
| 7 carte disegnate | 7 | 6, in 0,29 s | 7, in 2,5 s |
| Foto vera: 8 terre a ventaglio di un mazzo Commander | 2 | | 7, in 2,5 s |

I tempi comprendono due letture, diritta e capovolta. Quelli di PaddleOCR sullo stesso telefono sono 6,2-6,8 secondi a foto (sezione 12.4), su altre foto. Queste due foto vere sono prese da internet.

**Tre foto dei tavoli dell'utente**, da 1600x1200 pixel, lette con l'app. PaddleOCR è quello della pagina, eseguito sul computer:

| Foto | PaddleOCR | ML Kit | Tempo sull'S23 |
|---|---|---|---|
| Tavolo intero su un playmat, 14 carte con proxy e carte dell'avversario capovolte | 1 | 5, tutte incerte | 4,8 s |
| 4 carte da vicino, una capovolta | 4 | 4, tutte sicure | 4,7 s |
| 4 carte da vicino | 4 | 4, di cui 3 sicure | 3,8 s |

- **Il limite è la risoluzione.** Nella prima foto i titoli sono alti circa 10 pixel, e nessuno dei due lettori ci arriva. L'app scatta a 4080x3060, 6,5 volte quei pixel, ma lo stesso tavolo fotografato con l'app non è ancora stato provato.
- Le scritte del playmat fanno proporre carte che non ci sono: "Command Zone" diventa Command Tower. Restano tutte incerte, quindi non sono scelte da sole.
- **Le carte di lato si leggono**, senza un passaggio in più: con le stesse foto girate di 90 gradi le carte trovate sono 6, 4 e 4.

Che cosa si è imparato:

- **Le carte capovolte vanno girate davvero.** Dire a ML Kit che la foto è ruotata di 180 gradi non ha effetto sulle righe lette: bisogna ruotare i pixel e leggere due volte, tenendo per ogni riga la lettura migliore. Con una lettura sola si trova circa metà delle 40 carte.
- **Riquadri da 960 pixel, non altri.** A 1280 le carte trovate scendono a 29 su 40; a 720 ingranditi il tempo sale fino a 16 secondi. La scelta migliore è foto intera più riquadri da 960: circa 3-3,5 secondi in tutto.
- **`SURE` resta a 0,75.** ML Kit è meno sicuro di sé, e alzarne la fiducia è stato provato: si guadagnano una o due carte, ma ne diventano sicure anche di sbagliate. È meglio una carta giusta da confermare che una sbagliata sul board.
- **I riquadri tagliano le righe, e i pezzi ingannano**: un "Mountain" è venuto da "Land — Mountain Forest", un "Lance" da "Vigilance". Ora il riconoscimento scarta una riga che è il pezzo di una più lunga letta nello stesso punto, e in ogni punto tiene una carta sola. Su tutte le foto provate nessuna carta sbagliata risulta sicura, e quelle da controllare scendono da 20 a 12.

Se con le foto vere non bastasse, si eseguono i modelli di oggi con onnxruntime per Android, che non ha il limite di un solo thread della pagina web (sezione 12.4).

La lettura avviene sul telefono e la foto non esce, ma ML Kit manda a Google dati sull'uso e sulle prestazioni: oggi l'app contatta solo Scryfall, per le immagini delle carte. Pubblicandola, andrebbe dichiarato.

Dopo la prima versione, che scatta e legge, la stessa libreria permette la lettura dal vivo: si passa il telefono sul tavolo e le carte si aggiungono mano a mano.

### 14.5 Dimensioni e distribuzione

L'APK di prova è di 97 MB, per i soli telefoni a 64 bit: 18 sono il motore, 11 la libreria di ML Kit. Sul telefono, dopo qualche partita, si aggiungono circa 200 MB di dati, quasi tutti cache con il motore compilato: la cache può arrivare a 320, e Android può svuotarla. La musica ne aggiungerebbe 41 ed è fuori; senza, il tavolo ha solo gli effetti sonori. Una build di release, con il codice Kotlin ridotto, peserebbe meno: non è ancora stata fatta.

Per uso personale basta `adb install`. Da gennaio 2027 Google estende a tutti i paesi l'obbligo di registrare le app con uno sviluppatore verificato: le installazioni con adb ne sono escluse, e per dare l'app a pochi amici c'è un account gratuito fino a 50 dispositivi. Per il Play Store le dimensioni non sono un problema (limite di 500 MB), ma andrebbero prima valutati i diritti su nomi e immagini delle carte.

### 14.6 Che cosa è provato

| Affermazione | Stato |
|---|---|
| Il motore si compila per Android a 64 bit | Provato: libreria di 78 MB, allineata a 16 KB, con le otto funzioni per Kotlin |
| Risposte uguali tra motore nativo e WASM | Provato su 124 chiamate, sul Mac e sull'S23. Chiamate da un programma di prova, non ancora da Kotlin |
| Web Worker, WASM e iframe con i file presi dall'APK | Provato sull'S23: partita costruita e tavolo aperto |
| ML Kit sulle carte | Provato sull'S23 con quattro foto disegnate e cinque vere, tre delle quali dei tavoli dell'utente. Manca un tavolo intero fotografato con l'app |
| Fotocamera, permesso, galleria, annullamento, tasto indietro | Provati nell'app. Lo scatto è stato provato senza carte davanti; con le carte, una foto scelta dalla galleria |
| Causa del picco di memoria al tavolo | Trovata, nel codice di Chromium e con le misure (sezione 6.7) |
| Rimedio nella WebView | Provato nell'app, con il server al suo interno |
| Ripresa dopo la chiusura della WebView | Provata: torna il board, non la partita |
| Aggiornamento dell'app con il board salvato | Provato, reinstallando sopra |
| Partita senza internet | Provata bloccando alla pagina ogni indirizzo esterno: mancano solo le immagini delle carte. Non provata in modalità aereo |
| Durata della batteria, altri telefoni, build di release | Non provati |

Fonti: [ML Kit, riconoscimento del testo](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) e [Text.Line](https://developers.google.com/android/reference/com/google/mlkit/vision/text/Text.Line); [dati raccolti da ML Kit](https://developers.google.com/ml-kit/terms); [WebViewAssetLoader](https://developer.android.com/reference/androidx/webkit/WebViewAssetLoader); [chiusura della WebView](https://developer.android.com/develop/ui/views/layout/webapps/handle-termination); [versioni di androidx.webkit](https://developer.android.com/jetpack/androidx/releases/webkit); [pagine da 16 KB](https://developer.android.com/guide/practices/page-sizes); [verifica degli sviluppatori](https://developer.android.com/developer-verification/guides/faq) e [account a distribuzione limitata](https://support.google.com/android-developer-console/answer/17131204); [limiti di Google Play](https://support.google.com/googleplay/android-developer/answer/9859372).
