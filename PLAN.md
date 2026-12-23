Piano di Sviluppo: MTG Stack Analyzer (Frontend per phase.rs)
1. Obiettivo e Architettura

Costruire una web app leggera (PWA) che funge da Board State Builder per phase.rs (motore MTG in Rust compilato in WASM).
Il flusso è diviso in due viste distinte:

Builder View (Custom UI): Inserimento manuale rapido delle carte, assegnazione alle zone, impostazione di punti vita, fase e giocatore attivo.
Simulation View (phase.rs UI): Iniezione dello stato costruito nel motore WASM e passaggio completo del controllo alla UI di phase.rs in modalità Hotseat/Sandbox (controllo manuale di entrambi i giocatori, AI disattivata).

Vincoli architetturali:

Mobile Landscape-First: Tutta la UI del Builder deve essere progettata fin dal giorno 1 per schermi orizzontali da smartphone (es. 844x390px / 915x412px), con target touch >= 40px e zero scroll verticale superfluo. I primi test avverranno su PC usando la modalità responsive del browser.
No OCR in Fase 1: Nessuna fotocamera o OCR ora. Tuttavia, l'inserimento carte deve passare attraverso un concetto di "Card Pool" (lista di carte selezionate da smistare nelle zone) così da poter innestare il futuro modulo fotografico senza rifare la UI.
Non riscrivere il motore: Non modificare mai il codice Rust di phase.rs (crates/).
UI di phase.rs modificabile, se necessario: Si può intervenire sul client React (client/), ma solo quando il risultato non è ottenibile dal nostro codice, e solo con le regole della sezione 1.2.
phase.rs aggiornabile con un pull: Il repository upstream (https://github.com/phase-rs/phase) resta una dipendenza esterna. Aggiornarlo, ad esempio per supportare le carte di un nuovo set, non deve richiedere modifiche al nostro dominio né alla Builder View.

1.1 Architettura del codice (Ports & Adapters, SOLID)

Il nostro codice è diviso in livelli, con dipendenze che puntano solo verso il dominio:

Dominio (src/domain): BoardState, carte, zone, fasi, validazioni. TypeScript puro: nessun import da React o da phase.rs.
Porte (src/ports): interfacce piccole definite da noi, in base a ciò che serve all'app:
- CardCatalog: ricerca delle carte supportate.
- ScenarioLoader: riceve un BoardState e lo carica nel motore.
- SimulatorView: monta e smonta la vista di simulazione.
- BoardRepository: salva e rilegge il board (localStorage).
Adapter (src/adapters/phase): implementazione delle porte per phase.rs. È l'unica cartella che può importare codice, tipi o formati di phase.rs (Anti-Corruption Layer).
UI (src/ui): Builder View e shell. Usa dominio e porte, mai gli adapter.
Composition root (src/main.tsx): unico punto in cui gli adapter vengono collegati alle porte.

Come si traduce SOLID in pratica:
- Single Responsibility: la traduzione BoardState -> comandi del motore è separata dal loro invio.
- Open/Closed: una nuova sorgente di carte (es. OCR) o un nuovo motore si aggiungono con un nuovo adapter, senza toccare dominio e UI.
- Liskov: ogni porta ha una suite di contract test, eseguita sia sull'adapter reale sia sul fake usato nei test.
- Interface Segregation: più porte piccole, non un unico "PhaseService".
- Dependency Inversion: dominio e UI dipendono dalle porte, non da phase.rs.

I confini tra i livelli sono verificati da una regola ESLint (no-restricted-imports), non solo per convenzione.

1.2 Rapporto con il repository phase.rs

vendor/phase/ : git submodule dell'upstream, bloccato su un commit preciso e mai modificato a mano.
patches/ : le nostre modifiche alla UI, come file .patch piccoli e numerati, uno per scopo. Vengono applicate a una copia di build, quindi il submodule resta pulito e il pull non genera conflitti.
Se una patch non si applica più dopo un aggiornamento, lo script si ferma e indica quale: si corregge solo quella.

Ordine di preferenza per ogni modifica alla UI di phase.rs:
1. Configurazione o API già esistenti.
2. Codice nostro attorno alla UI (wrapper, override CSS).
3. Patch minima, che aggiunge un punto di aggancio e lascia la logica nel nostro codice. Se è utile a tutti, proporla anche come PR all'upstream.

Attenzione: il solo pull non basta per avere le nuove carte. Vanno rigenerati anche il WASM e i dati carte (scripts/build-wasm.sh e scripts/gen-card-data.sh dell'upstream). Se ne occupa un unico comando, npm run update:phase (Milestone 0B). Una carta nuova può inoltre essere presente nei dati ma non ancora gestita del tutto dal motore.
2. Milestone Operative
Milestone 0: Analisi del Repository phase.rs

Prima di scrivere codice applicativo, l'agente deve ispezionare il codebase di phase.rs.

Risultati preliminari (letti nel codice al commit 022f748 del 23/12/2026, non ancora provati a runtime):
- Il JSON completo di GameState è molto grande e cambia spesso (43 degli ultimi 200 commit toccano game_state.rs). Non va costruito a mano.
- Esistono comandi di debug adatti a costruire un board: CreateCard, SetTapped, SetSummoningSickness, ModifyCounters, SetLife, SetPhase, RemoveObject. In una partita locale è autorizzato a inviarli il giocatore 0, anche per oggetti dell'avversario.
- Esiste una modalità "local" (hot-seat), ma la UI assegna sempre il posto 0 a chi gioca (usePlayerId.ts). Il controllo di P2 è quindi il primo candidato per una patch.
- SetPhase svuota lo stack e azzera il combattimento.
- Il motore espone search_cards_js per la ricerca carte e import_game_state per caricare un salvataggio.

[ ] Individuare lo schema esatto di GameState (o del formato JSON accettato da "Load Game State").
[ ] Verificare come WasmAdapter inizializza una partita da uno stato custom.
[ ] Provare a runtime la costruzione di un board con i comandi di debug, compresa la gestione di mulligan e mano iniziale.
[ ] Verificare se è possibile partire con oggetti già sullo stack o con attaccanti già dichiarati. In caso contrario si parte dalla fase precedente, con le carte in mano, e si eseguono le azioni nella simulazione.
[ ] Scegliere come montare la UI di phase.rs (import dei componenti o build separata), preferendo la soluzione con meno patch.
[ ] Verificare se esiste già una modalità Hotseat / Pass-and-Play (controllo di entrambi i giocatori senza AI) o cosa serve per abilitarla.
[ ] Individuare dove risiede l'elenco delle carte supportate dal motore (per limitare l'autocomplete solo alle carte realmente simulabili).

Criterio di accettazione: Un file ARCHITECTURE_NOTES.md con lo schema minimo del GameState e la lista dei punti di integrazione esatti e delle eventuali patch necessarie, ciascuna motivata.

Milestone 0B: Struttura del Progetto & Aggiornamento di phase.rs
[ ] Inizializzare il repository git e aggiungere phase.rs come submodule in vendor/phase.
[ ] Installare i prerequisiti di build mancanti: Rust (rustup), pnpm, wasm-bindgen e, per le build di release, wasm-opt.
[ ] Creare le cartelle domain, ports, adapters/phase e ui, con la regola ESLint sui confini.
[ ] Creare npm run update:phase, che in sequenza: aggiorna il submodule, applica le patch, rigenera WASM e dati carte, esegue contract test e smoke test. Il nuovo commit del submodule viene registrato solo se tutto passa; altrimenti si resta sulla versione precedente.
[ ] Registrare in un file la versione di phase.rs in uso e mostrarla nell'app, per capire subito con quale motore è stato provato uno scenario.

Criterio di accettazione: Partendo da un commit upstream precedente, npm run update:phase porta a quello più recente senza modifiche manuali al nostro codice. Una patch resa volutamente incompatibile blocca l'aggiornamento con un errore chiaro, lasciando funzionante la versione precedente.

Milestone 1: Shell Applicativa & Layout Landscape
[ ] Creare lo scheletro dell'app (React + TypeScript, coerente con il client di phase.rs).
[ ] Implementare un router/switcher di stato a due modalità: BUILDER <-> SIMULATOR (con tasto rapido "Torna al Builder / Modifica Stato").
[ ] Impostare il layout base della BUILDER view ottimizzato per landscape mobile (testato su PC in viewport 844x390px):
Barra superiore compatta (max 48px): Selettore Giocatore Attivo (P1/P2), Selettore Fase/Step (es. Main 1, Declare Attackers, Declare Blockers, End Step), Punti Vita P1/P2, bottone primario "Avvia Simulazione".
Area centrale divisa in 3 pannelli orizzontali:
Sinistra (25%): Ricerca rapida + Card Pool temporaneo.
Centro (37.5%): Zone Giocatore 1 (Battlefield, Hand, Graveyard, Exile).
Destra (37.5%): Zone Giocatore 2 (Battlefield, Hand, Graveyard, Exile).

Criterio di accettazione: Interfaccia navigabile su PC a 844x390px senza tagli, sovrapposizioni o scrollbar orizzontali.

Milestone 2: Indice Carte Locale & Inserimento Rapido
[ ] Generare/importare un indice leggero in locale (solo name, id, types, mana_cost) delle carte supportate da phase.rs, esposto tramite la porta CardCatalog. L'indice è sempre generato dai dati di phase.rs, mai mantenuto a mano, così si aggiorna con npm run update:phase.
[ ] Implementare un campo di ricerca con fuzzy search / autocomplete istantaneo (zero chiamate di rete durante la digitazione).
[ ] Implementare il flusso rapido:
Digita 3-4 lettere -> seleziona carta (o premi Invio).
La carta entra nel Card Pool (oppure assegnazione diretta 1-tap alla zona attiva).
Tap su una carta nel Pool -> tap sulla zona di destinazione (P1/P2 Battlefield, Hand, Graveyard, Exile, Stack).
[ ] Aggiungere controlli rapidi per le carte sul Battlefield (tap sulla carta per aprire un popover compatto):
Toggle Tapped / Untapped
Toggle Summoning Sickness (default: false per velocizzare il setup)
Contatore rapido segnalini +1/+1 o fedeltà.

Criterio di accettazione: L'utente riesce a ricreare un board con 6 carte tra i due giocatori in meno di 20 secondi usando solo mouse/tap.

Milestone 3: State Bridge & Handoff a phase.rs
[ ] Implementare l'adapter PhaseScenarioLoader (porta ScenarioLoader), in due parti:
- un traduttore puro BoardState -> lista ordinata di comandi di debug, testabile senza WASM;
- un esecutore che avvia una partita locale e invia i comandi al motore.
[ ] Lasciare al motore la creazione degli oggetti e dei campi interni, senza generare il JSON di GameState. Le carte entrano sul Battlefield senza attivare gli effetti di ingresso (run_etb: false).
[ ] Se il motore rifiuta un comando, mostrare quale carta o impostazione ha causato l'errore e restare nel Builder.
[ ] Gestire automaticamente i campi "nascosti" con default sensati:
Timestamp progressivi per i permanenti sul Battlefield: creare le carte nell'ordine di inserimento e lasciare che sia il motore ad assegnarli.
Priorità iniziale assegnata al Giocatore Attivo (o al controllore dell'ultimo oggetto in pila, se la Milestone 0 conferma che lo stack può essere popolato).
Librerie fittizie (es. 10 carte base) per evitare che il motore dichiari sconfitta immediata per deck-out al primo pescaggio.
[ ] Collegare il bottone "Avvia Simulazione": carica il board tramite ScenarioLoader e monta la UI di phase.rs tramite SimulatorView, in modalità controllo manuale per entrambi i giocatori.
[ ] Aggiungere un pulsante "Reset / Modifica Board" per tornare alla BUILDER view mantenendo lo stato precedentemente configurato (utile per testare varianti dello stesso scenario).

Criterio di accettazione: Creare uno scenario con 2 creature in campo, 1 istantaneo in mano a P1 e 1 counter in mano a P2 -> avviare la simulazione -> lanciare l'istantaneo, passare priorità, rispondere col counter e risolvere correttamente lo stack dentro la UI di phase.rs. Lo stesso scenario diventa lo smoke test automatico di npm run update:phase.

Milestone 4: Adattamento Mobile Landscape & PWA
[ ] Configurare manifest.json ("display": "standalone", "orientation": "landscape").
[ ] Aggiungere un avviso non invasivo ("Ruota il telefono in orizzontale") se l'app viene aperta in portrait su mobile.
[ ] Verificare l'usabilità touch della UI di phase.rs su smartphone reale in landscape; applicare eventuali override CSS mirati o, se non bastano, una patch secondo la sezione 1.2 (solo se pannelli laterali o pulsanti risultano tagliati su schermi da 6").

Criterio di accettazione: App installabile come PWA su smartphone, usabile fluidamente in orizzontale dal setup alla risoluzione dello stack.

Milestone 5 (Futura): Predisposizione Modulo Fotografia / OCR

Da NON implementare ora, ma mantenere compatibile:

Il componente CardPool della Milestone 2 deve accettare in ingresso un array tipizzato CardCandidate[] ({ rawText?: string, matchedCardId: string, confidence: number }).
In futuro, il modulo fotocamera/OCR dovrà soltanto popolare questo stesso CardPool, lasciando invariato tutto il resto dell'app.
3. Regole Operative per l'Agente AI
Un passo alla volta: Completa una Milestone e verifica i criteri di accettazione prima di passare alla successiva.
Testabile subito: Mantieni sempre uno script di avvio locale (npm run dev) funzionante senza backend esterni.
Salvataggio locale: Salva automaticamente lo stato corrente del Builder in localStorage così che un refresh della pagina durante i test non faccia perdere il board configurato.
Confini rispettati: Nessun import da phase.rs fuori da src/adapters/phase e nessuna modifica diretta in vendor/phase.
Patch motivate: Ogni file in patches/ spiega in testa a cosa serve e perché non bastava una soluzione esterna.
Aggiornamenti isolati: L'aggiornamento di phase.rs va in un commit separato dalle modifiche funzionali.
