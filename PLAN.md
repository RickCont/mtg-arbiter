Piano di Sviluppo: MTG Stack Analyzer (Frontend per phase.rs)
1. Obiettivo e Architettura

Costruire una web app leggera (PWA) che funge da Board State Builder per phase.rs (motore MTG in Rust compilato in WASM).
Il flusso è diviso in due viste distinte:

Builder View (Custom UI): Inserimento manuale rapido delle carte, assegnazione alle zone, impostazione di punti vita, fase e giocatore attivo.
Simulation View (phase.rs UI): Iniezione dello stato costruito nel motore WASM e passaggio completo del controllo alla UI di phase.rs in modalità Hotseat/Sandbox (controllo manuale di tutti i giocatori, AI disattivata).

Formato di riferimento: Commander multiplayer. 4 e 5 giocatori sono il caso d'uso principale, da progettare e testare fin dall'inizio. L'app supporta da 2 a 6 giocatori (limite di phase.rs per Commander), con 4 come default.

Vincoli architetturali:

Numero di giocatori mai fisso nel codice: Dominio, porte, adapter e UI lavorano su una lista di giocatori (players[]), mai su campi distinti P1/P2.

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

Attenzione: il solo pull non basta per avere le nuove carte. Vanno rigenerati anche il WASM e i dati carte (scripts/build-wasm.sh e scripts/gen-card-data.sh dell'upstream). Se ne occupa un unico comando, npm run update:phase (Milestone 0B), che li fa compilare da GitHub Actions nel nostro repository. Una carta nuova può inoltre essere presente nei dati ma non ancora gestita del tutto dal motore.
2. Milestone Operative
Milestone 0: Analisi del Repository phase.rs

Prima di scrivere codice applicativo, l'agente deve ispezionare il codebase di phase.rs.

Risultati preliminari (letti nel codice al commit 022f748 del 23/12/2026, non ancora provati a runtime):
- Il JSON completo di GameState è molto grande e cambia spesso (43 degli ultimi 200 commit toccano game_state.rs). Non va costruito a mano.
- Esistono comandi di debug adatti a costruire un board: CreateCard, SetTapped, SetSummoningSickness, ModifyCounters, SetLife, SetPhase, RemoveObject. In una partita locale è autorizzato a inviarli il giocatore 0, anche per oggetti dell'avversario.
- Esiste una modalità "local" (hot-seat), ma la UI assegna sempre il posto 0 a chi gioca (usePlayerId.ts). Il controllo degli altri giocatori è quindi il primo candidato per una patch.
- SetPhase svuota lo stack e azzera il combattimento.
- Il formato Commander di phase.rs accetta da 2 a 6 giocatori, con 40 punti vita e sconfitta a 21 danni da comandante. L'avvio di una partita accetta il numero di giocatori.
- Non risultano comandi di debug per designare un comandante o impostare tassa e danni da comandante. Il comandante va quindi dichiarato nel mazzo all'avvio e poi spostato nella zona voluta (MoveToZone).
- Il motore espone search_cards_js per la ricerca carte e import_game_state per caricare un salvataggio.

[x] Individuare lo schema esatto di GameState (o del formato JSON accettato da "Load Game State").
[x] Verificare come WasmAdapter inizializza una partita da uno stato custom.
[x] Provare a runtime la costruzione di un board con i comandi di debug, compresa la gestione di mulligan e mano iniziale.
[x] Verificare se è possibile partire con oggetti già sullo stack o con attaccanti già dichiarati. In caso contrario si parte dalla fase precedente, con le carte in mano, e si eseguono le azioni nella simulazione.
[x] Avviare una partita Commander locale con 4 e con 5 giocatori senza AI, verificando che si possa agire e passare priorità da ogni posto e vedere la mano di chi deve agire.
[x] Verificare come impostare danni da comandante e tassa già accumulati. Se non c'è un comando, valutare nell'adapter: esportazione dello stato dal motore, modifica dei soli campi interessati e reimportazione.
[x] Scegliere come montare la UI di phase.rs (import dei componenti o build separata), preferendo la soluzione con meno patch.
[x] Verificare se esiste già una modalità Hotseat / Pass-and-Play (controllo di tutti i giocatori senza AI) o cosa serve per abilitarla.
[x] Individuare dove risiede l'elenco delle carte supportate dal motore (per limitare l'autocomplete solo alle carte realmente simulabili).

Criterio di accettazione: Un file ARCHITECTURE_NOTES.md con lo schema minimo del GameState e la lista dei punti di integrazione esatti e delle eventuali patch necessarie, ciascuna motivata.

Esito: milestone completata il 23/12/2026, vedi ARCHITECTURE_NOTES.md. Le prove confermano i risultati preliminari qui sopra, tranne uno: per controllare gli altri giocatori non serve nessuna patch.

Milestone 0B: Struttura del Progetto & Aggiornamento di phase.rs
[x] Inizializzare il repository git e aggiungere phase.rs come submodule in vendor/phase.
[x] Compilare phase.rs con GitHub Actions nel nostro repository: motore WASM, dati carte e UI dallo stesso commit. Rust, pnpm, wasm-bindgen e wasm-opt servono solo lì, non sul computer locale.
[x] Creare le cartelle domain, ports, adapters/phase e ui, con la regola ESLint sui confini.
[x] Creare npm run update:phase, che in sequenza: scarica il nuovo commit, verifica che le patch si applichino, fa rigenerare WASM, dati carte e UI da GitHub Actions, esegue contract test e smoke test sul risultato. Il nuovo commit del submodule viene registrato solo se tutto passa; altrimenti si resta sulla versione precedente.
[x] Registrare in un file la versione di phase.rs in uso e mostrarla nell'app, per capire subito con quale motore è stato provato uno scenario.

Criterio di accettazione: Partendo da un commit upstream precedente, npm run update:phase porta a quello più recente senza modifiche manuali al nostro codice. Una patch resa volutamente incompatibile blocca l'aggiornamento con un errore chiaro, lasciando funzionante la versione precedente.

Esito: milestone completata il 23/12/2026. I comandi sono nel README.md, le scelte di build nella sezione 10 di ARCHITECTURE_NOTES.md. Entrambe le prove del criterio sono riuscite: phase.rs è passato da 022f748 a cc0b2f5 senza adattare il nostro codice, e una patch incompatibile ha bloccato l'aggiornamento lasciando in uso la versione precedente.

Milestone 1: Shell Applicativa & Layout Landscape
[x] Creare lo scheletro dell'app (React + TypeScript, coerente con il client di phase.rs).
[x] Implementare un router/switcher di stato a due modalità: BUILDER <-> SIMULATOR (con tasto rapido "Torna al Builder / Modifica Stato").
[x] Impostare il layout base della BUILDER view ottimizzato per landscape mobile (testato su PC in viewport 844x390px):
Barra superiore compatta (max 48px): Selettore Giocatore Attivo (da P1 a P6), Selettore Fase/Step (es. Main 1, Declare Attackers, End Step), numero di giocatori, bottone primario "Avvia Simulazione".
Declare Blockers non è selezionabile nella prima versione, perché richiede attacchi già dichiarati: si parte da Declare Attackers e si attacca nella simulazione.
Area centrale divisa in 2 pannelli:
Sinistra (25%): Ricerca rapida + Card Pool temporaneo.
Destra (75%): Board dei giocatori, composto da:
- Una striscia di tab, una per giocatore, sempre visibile, con nome, punti vita e numero di permanenti. Un tap seleziona il giocatore.
- Le zone del giocatore selezionato a tutta larghezza: Battlefield, Hand, Graveyard, Exile, Command Zone.
Mostrare 4-5 board completi insieme a 844x390px renderebbe i target più piccoli di 40px: per questo si modifica un giocatore alla volta.
[x] Pannello compatto per giocatore: punti vita (default 40), danni ricevuti da ciascun comandante, tassa del comandante.

Criterio di accettazione: Interfaccia navigabile su PC a 844x390px con 4, 5 e 6 giocatori, senza tagli, sovrapposizioni o scrollbar orizzontali. Ogni giocatore è raggiungibile con un solo tap.

Esito: milestone completata il 23/12/2026. Il criterio è verificato nel browser da tests/ui/builder.test.ts, con 2-6 giocatori a 844x390, 915x412 e 750x340, anche con valori alti e nomi lunghi. Il board si salva già da solo nel browser. La ricerca delle carte e la simulazione hanno per ora solo il loro spazio.

Milestone 2: Indice Carte Locale & Inserimento Rapido
[x] Generare/importare un indice leggero in locale (solo name, id, types, mana_cost) delle carte supportate da phase.rs, esposto tramite la porta CardCatalog. L'indice è sempre generato dai dati di phase.rs, mai mantenuto a mano, così si aggiorna con npm run update:phase.
[x] Implementare un campo di ricerca con fuzzy search / autocomplete istantaneo (zero chiamate di rete durante la digitazione).
[x] Implementare il flusso rapido:
Digita 3-4 lettere -> seleziona carta (o premi Invio).
La carta entra nel Card Pool (oppure assegnazione diretta 1-tap alla zona attiva).
Tap su una carta nel Pool -> tap sulla zona di destinazione (Battlefield, Hand, Graveyard, Exile, Command Zone del giocatore selezionato). Lo Stack non è una destinazione nella prima versione: la magia si mette in mano e si lancia nella simulazione. Per assegnare a un altro giocatore: tap sulla sua tab, poi sulla zona.
[x] Permettere di segnare una carta come comandante (anche due, per Partner e simili), in qualunque zona si trovi.
[x] Aggiungere controlli rapidi per le carte sul Battlefield (tap sulla carta per aprire un popover compatto):
Toggle Tapped / Untapped
Toggle Summoning Sickness (default: false per velocizzare il setup)
Contatore rapido segnalini +1/+1 o fedeltà.

Criterio di accettazione: L'utente riesce a ricreare un board Commander con 4 giocatori e 12 carte totali in meno di 45 secondi, usando solo la tastiera per la ricerca e mouse/tap per il resto.

Esito: milestone completata il 23/12/2026. L'indice contiene 29.302 carte e si rigenera da solo a ogni nuova versione di phase.rs (sezione 7 di ARCHITECTURE_NOTES.md). Lo scenario del criterio è in tests/ui/cards.test.ts: 59 tasti e 10 tocchi. Eseguito da uno script a ritmo umano (0,28 secondi per tasto, 2,1 per tocco) ha richiesto 38 secondi, senza pause per pensare: resta da confermare con una persona e un cronometro. Non ci sono ancora i token, che il motore tiene in un catalogo a parte, né la ricerca per nome della seconda faccia di una carta.

Milestone 3: State Bridge & Handoff a phase.rs
[x] Implementare l'adapter PhaseScenarioLoader (porta ScenarioLoader), in due parti:
- un traduttore puro BoardState -> lista ordinata di comandi di debug, testabile senza WASM;
- un esecutore che avvia una partita locale e invia i comandi al motore.
[x] Lasciare al motore la creazione degli oggetti e dei campi interni, senza generare il JSON di GameState. Le carte entrano sul Battlefield senza attivare gli effetti di ingresso (run_etb: false).
[x] Se il motore rifiuta un comando, mostrare quale carta o impostazione ha causato l'errore e restare nel Builder.
[x] Gestire automaticamente i campi "nascosti" con default sensati:
Timestamp progressivi per i permanenti sul Battlefield: creare le carte nell'ordine di inserimento e lasciare che sia il motore ad assegnarli.
Partita avviata in formato Commander con il numero di giocatori del board e l'ordine di turno dato dall'ordine dei posti.
Priorità iniziale assegnata al Giocatore Attivo.
Librerie fittizie (es. 10 carte base) per evitare che il motore dichiari sconfitta immediata per deck-out al primo pescaggio.
[x] Collegare il bottone "Avvia Simulazione": carica il board tramite ScenarioLoader e monta la UI di phase.rs tramite SimulatorView, in modalità controllo manuale per tutti i giocatori. La vista segue chi deve agire e indica sempre chiaramente di chi si tratta.
[x] Aggiungere un pulsante "Reset / Modifica Board" per tornare alla BUILDER view mantenendo lo stato precedentemente configurato (utile per testare varianti dello stesso scenario).

Criterio di accettazione: Creare uno scenario Commander con 4 giocatori, un comandante per ciascuno, 2 creature in campo, 1 istantaneo in mano a P1 e 1 counter in mano a P3 (con il mana necessario) -> avviare la simulazione -> lanciare l'istantaneo con P1, passare priorità con P2, rispondere col counter da P3, far passare tutti i giocatori e risolvere correttamente lo stack dentro la UI di phase.rs. Lo stesso scenario diventa lo smoke test automatico di npm run update:phase, eseguito anche con 5 giocatori.

Esito: milestone completata il 23/12/2026. Lo scenario del criterio è in tests/phase/smoke.test.ts, con 4 e con 5 giocatori: il board si compone nel Builder, si gioca a tocchi nella UI di phase.rs, si ritrova intatto con "Modifica board" e riparte con una variante. Accanto alla partita una striscia dice sempre chi agisce. Se il board non può esistere secondo le regole, o contiene un comandante non ammesso, l'app spiega quali carte correggere. Per cercare difetti sono stati costruiti anche board casuali, da 2 a 6 giocatori e circa 48 carte l'uno: dopo le correzioni, oltre 300 di fila senza guasti.
Limiti (sezione 5.7 di ARCHITECTURE_NOTES.md): le Aure si mettono in mano e si lanciano, gli Equipaggiamenti entrano staccati, e le carte che entrano con segnalini o con una scelta partono senza. Mancano ancora i token. Da provare su un telefono reale, nella Milestone 4: memoria e tempi di avvio.

Milestone 4: Adattamento Mobile Landscape & PWA
[x] Configurare manifest.json ("display": "standalone", "orientation": "landscape").
[x] Aggiungere un avviso non invasivo ("Ruota il telefono in orizzontale") se l'app viene aperta in portrait su mobile.
[ ] Verificare l'usabilità touch della UI di phase.rs su smartphone reale in landscape con 4 e 5 giocatori; applicare eventuali override CSS mirati o, se non bastano, una patch secondo la sezione 1.2 (solo se pannelli laterali o pulsanti risultano tagliati su schermi da 6").

Criterio di accettazione: App installabile come PWA su smartphone, usabile fluidamente in orizzontale dal setup alla risoluzione dello stack.

Esito provvisorio, 23/12/2026: tutto ciò che si può verificare senza un telefono è fatto; manca la prova su un telefono vero (INSTALL.md, sezione 4). Il manifest si chiama manifest.webmanifest, perché la cartella public è la build di phase.rs (sezione 11 di ARCHITECTURE_NOTES.md). Un service worker fa funzionare l'app anche senza rete, dopo la prima partita. tests/pwa/pwa.test.ts verifica sulla build vera che Chrome la consideri installabile e che, dopo una partita, ne avvii un'altra a server spento. Nella UI di phase.rs, a 844x390, 915x412 e 750x340 con 4 e 5 giocatori, pulsanti della partita e mano a tutto schermo restano sullo schermo, grandi a sufficienza e scoperti (tests/phase/mobile.test.ts): non sono serviti override né patch. npm run phone porta la build sul telefono in https, per installarla; provato in emulazione attraverso il tunnel: prima partita pronta in 35 secondi. Restano da misurare sul telefono memoria e tempi.

Milestone 5 (Futura): Predisposizione Modulo Fotografia / OCR

Da NON implementare ora, ma mantenere compatibile:

Il componente CardPool della Milestone 2 deve accettare in ingresso un array tipizzato CardCandidate[] ({ rawText?: string, matchedCardId: string, confidence: number }).
In futuro, il modulo fotocamera/OCR dovrà soltanto popolare questo stesso CardPool, lasciando invariato tutto il resto dell'app.

Esito provvisorio, 24/12/2026: fatta in anticipo, su richiesta. Il pulsante "Da una foto" mette nel pool le carte riconosciute in una foto, come CardCandidate[], dopo che chi guarda la foto le ha controllate: il resto dell'app non cambia. Il testo lo legge PaddleOCR nel browser, senza server: la foto non lascia il telefono e, dopo la prima, la lettura funziona anche senza rete. Si riconoscono solo i nomi inglesi. Provata su foto di partite cercate online e su un tavolo disegnato dai test (sezione 12 di ARCHITECTURE_NOTES.md); mancano tempi e memoria su un telefono vero (INSTALL.md, sezione 4).

Milestone 6 (In corso): App Android nativa con ML Kit

Studio, misure e struttura sono nella sezione 14 di ARCHITECTURE_NOTES.md. L'app è un progetto Kotlin che contiene tutto (interfaccia, motore, carte), con fotocamera e lettura delle foto native. Builder e tavolo di phase.rs restano quelli di oggi, in una WebView, e il motore resta in WASM: è lo stesso codice, e npm run update:phase non cambia. La PWA non serve più se l'app nativa funziona (deciso dall'utente il 24/12/2026): si toglie nel passo 6.6, non prima.

Ogni passo si prova sul telefono prima di cominciare il successivo.

[ ] 6.1 Prova di ML Kit. Fatta il 24/12/2026 su un Galaxy S23: su tre foto dei tavoli dell'utente trova 4 carte su 4, 4 su 4 e 5 su 14 (PaddleOCR 4, 4 e 1). La terza è un tavolo intero a 1600x1200 pixel, dove i titoli sono troppo piccoli per entrambi. Manca lo stesso tavolo fotografato con l'app, che scatta a 4080x3060.
[x] 6.2 Guscio: cartella android/, una sola schermata orizzontale con la WebView e un server HTTP dentro l'app. Dalla seconda partita il tavolo si apre in 3 secondi con un picco di 0,51-0,54 GB; la prima dopo un'installazione ne chiede 7 e arriva a 1,4 GB. Resta da capire la CPU a partita ferma, più alta che in Samsung Internet.
[x] 6.3 Fotocamera: CameraX e ML Kit dietro la porta CardCamera. Alla WebView arrivano solo le righe lette, mai la foto. L'elenco da controllare non cambia; il riconoscimento dei nomi ora scarta i pezzi di righe più lunghe.
[ ] 6.4 Build: APK firmato prodotto da GitHub Actions, installabile con adb.
[ ] 6.5 Facoltativo, solo se le misure lo giustificano: motore Rust compilato per Android al posto del WASM (sezione 14.3 di ARCHITECTURE_NOTES.md).
[ ] 6.6 Togliere la PWA, quando l'app nativa avrà superato il criterio di accettazione: service worker, pacchetti, npm run phone, PaddleOCR e i suoi modelli. Resta npm run dev, che serve a sviluppare.

Criterio di accettazione: sul Galaxy S23, con il computer spento e in modalità aereo, l'app installata da zero compone un board con una foto, avvia la partita e risolve lo stack dello scenario della Milestone 3. Sulle stesse foto trova almeno le carte che trova PaddleOCR, in meno tempo (oggi 6,2-6,8 secondi). Dopo un aggiornamento dell'app il board salvato c'è ancora.
3. Regole Operative per l'Agente AI
Un passo alla volta: Completa una Milestone e verifica i criteri di accettazione prima di passare alla successiva.
Testabile subito: Mantieni sempre uno script di avvio locale (npm run dev) funzionante senza backend esterni.
Salvataggio locale: Salva automaticamente lo stato corrente del Builder in localStorage così che un refresh della pagina durante i test non faccia perdere il board configurato.
Confini rispettati: Nessun import da phase.rs fuori da src/adapters/phase e nessuna modifica diretta in vendor/phase.
Patch motivate: Ogni file in patches/ spiega in testa a cosa serve e perché non bastava una soluzione esterna.
Aggiornamenti isolati: L'aggiornamento di phase.rs va in un commit separato dalle modifiche funzionali.
