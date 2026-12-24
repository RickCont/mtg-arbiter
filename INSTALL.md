# Installare e provare il progetto su un nuovo dispositivo

Il progetto si installa su un computer. Sul telefono l'app arriva in due modi (sezione 4): come app Android nativa, installata con il cavo, o come pagina servita dal computer.

## 1. Preparare il computer

Provato su macOS. Su Linux i comandi sono gli stessi; su Windows serve WSL, perché gli script usano una shell Unix. Nessuno dei due è stato provato.

Servono circa 1,5 GB liberi e questi programmi:

| Programma | A cosa serve |
|---|---|
| [Node.js](https://nodejs.org) 24 o successivo | Avvia l'app |
| [Git](https://git-scm.com) | Scarica il progetto |
| [CLI di GitHub](https://cli.github.com) e un account GitHub | Scarica la build di phase.rs |
| [Google Chrome](https://www.google.com/chrome) | Esegue i test |
| [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) | Facoltativo: porta l'app sul telefono in https, per installarla |

Su macOS, con [Homebrew](https://brew.sh):

```sh
brew install node git gh cloudflared
brew install --cask google-chrome
gh auth login
```

## 2. Installare

```sh
git clone https://github.com/RickCont/mtg-arbiter.git
cd mtg-arbiter
npm install
npm run setup:phase
npm run dev
```

Poi si apre `http://localhost:5173`. È pensata per un telefono in orizzontale: nel browser del computer conviene usare la modalità responsive, a 844x390.

`setup:phase` scarica circa 300 MB e poi esegue i test sul motore: qualche minuto in tutto. Alla fine deve comparire "phase.rs … è in uso".

## 3. Controllare che funzioni

**In automatico:** `npm test` deve finire senza errori. Dura un paio di minuti.

**A mano**, in cinque minuti:

1. Con 4 giocatori, mettere sul board queste carte. Si cercano per nome, in inglese.

   | Giocatore | Command Zone | Battlefield | Hand |
   |---|---|---|---|
   | P1 | Krenko, Mob Boss | Hill Giant, Mountain | Lightning Bolt |
   | P2 | Atraxa, Praetors' Voice | Grizzly Bears | |
   | P3 | Talrand, Sky Summoner | Island, Island | Counterspell |
   | P4 | Rhys the Redeemed | | |

2. Toccare **Avvia simulazione**. A sinistra deve comparire "Agisce P1".
3. P1 lancia Lightning Bolt su Grizzly Bears e passa la priorità. Passa anche P2.
4. P3 risponde con Counterspell su Lightning Bolt. Poi passano tutti.
5. Risultato atteso: Lightning Bolt e Counterspell sono nei cimiteri, Grizzly Bears è ancora in gioco.
6. Toccare **Modifica board**: il board è quello di prima.

## 4. Provare da un telefono

### App Android nativa

Contiene tutto, quindi gioca senza rete e senza computer, e legge le foto con ML Kit. Provata su un Galaxy S23. Servono Android 10 o successivo su un telefono a 64 bit e, sul computer, [Android Studio](https://developer.android.com/studio) con la piattaforma Android 36. La prima volta Gradle scarica circa 1,4 GB.

1. Sul telefono attivare le **Opzioni sviluppatore** e il **Debug USB**, collegarlo con il cavo e accettare la richiesta.
2. Sul computer avviare `npm run android`: costruisce l'app, la installa e la apre. Un aggiornamento si fa allo stesso modo, e il board salvato resta.
3. Dopo la prima apertura, o dopo un aggiornamento, giocare una partita e poi chiudere e riaprire l'app: da lì il motore compilato resta in memoria sul disco, e il tavolo si apre in 3 secondi circa invece di 7.
4. Ripetere la prova a mano della sezione 3.
5. Toccare il pulsante con la fotocamera, accanto al campo di ricerca, e fotografare le carte con **Scatta** o sceglierne una foto con **Dalla galleria**. Le carte trovate compaiono in un elenco: quelle sicure sono già scelte, quelle con il punto interrogativo vanno controllate.

È una build di prova: conserva l'ultima foto letta nei file privati dell'app, per capire che cosa non si è letto. Con il telefono collegato si copia sul computer con `adb exec-out run-as app.arbiter cat files/last-photo.jpg > foto.jpg`. La musica di phase.rs non c'è, perché da sola pesa 41 MB; gli effetti sonori sì. Senza rete mancano le immagini delle carte, che arrivano da Scryfall.

### Pagina installata dal browser

Installare l'app e farla funzionare senza rete richiede https, che la rete di casa non dà. `npm run phone` costruisce l'app, la serve com'è e la pubblica con un tunnel temporaneo di Cloudflare: un indirizzo https a caso, valido finché il comando resta attivo.

1. Sul computer avviare `npm run phone`. Dopo qualche secondo compaiono un codice QR e l'indirizzo, che finisce in `trycloudflare.com`.
2. Sul telefono inquadrare il codice con la fotocamera, o scrivere l'indirizzo. L'app scarica dal computer tutto ciò che le serve: circa 74 MB, meglio il Wi-Fi, e 136 MB sul telefono. Finché non ha finito mostra una barra con la percentuale e non si usa; quando sparisce, il computer non serve più, fino al prossimo aggiornamento.
3. Installare l'app:
   - **Android, Chrome:** menu ⋮, poi **Installa app** (o **Aggiungi a schermata Home**).
   - **iPhone, Safari:** pulsante Condividi, poi **Aggiungi alla schermata Home**.
4. Aprirla dalla schermata Home: parte a tutto schermo, e su Android già in orizzontale. Su iPhone l'orientamento non si blocca: in verticale compare l'avviso "Ruota il telefono in orizzontale".
5. Ripetere la prova a mano della sezione 3.
6. Provare il pulsante con la fotocamera, accanto al campo di ricerca: la prima volta il browser chiede il permesso per la fotocamera. Fotografare alcune carte in inglese, da vicino e con buona luce, con **Scatta**; **Dalla galleria** sceglie una foto già fatta. Le carte trovate compaiono in un elenco: quelle sicure sono già scelte, quelle con il punto interrogativo vanno controllate.
7. Con il comando fermo, o in modalità aereo, l'app gioca con qualunque carta e legge le foto. Le immagini delle carte arrivano da Scryfall: senza nessuna rete, quelle mai viste mancano.

Ogni avvio di `npm run phone` dà un indirizzo nuovo, e per il telefono è un'altra app, con un board vuoto. Togliere dalla schermata Home quella vecchia non basta: i suoi dati, circa 140 MB, restano in Chrome, legati al suo indirizzo, e l'app nuova non può toccarli. Si cancellano da Chrome: **⋮** → **Impostazioni** → **Impostazioni sito** → **Tutti i siti**, poi l'indirizzo vecchio e **Cancella e reimposta**. Finché il comando è attivo, chiunque abbia l'indirizzo può aprire l'app (solo l'app: non il resto del computer). Si ferma con Ctrl+C.

### Nel browser, sulla rete di casa

Più rapido per guardare una modifica, ma senza installazione né funzionamento senza rete.

1. Collegare telefono e computer alla stessa rete Wi-Fi.
2. Sul computer avviare `npm run dev -- --host`. Se macOS chiede di accettare connessioni in entrata, consentire.
3. Sul telefono, in orizzontale, aprire l'indirizzo indicato come `Network`, per esempio `http://192.168.1.20:5173`.

Finché il comando è attivo, chiunque sia sulla stessa rete può aprire l'app. Si ferma con Ctrl+C.

### Cosa annotare

Il punto delicato è la memoria, e su un telefono vero l'app non è ancora stata provata. Per misurarla con precisione, collegando il telefono al computer, c'è [PROFILING.md](PROFILING.md). Anche senza strumenti conviene annotare:

- modello del telefono e browser;
- secondi tra **Avvia simulazione** e il tavolo pronto, la prima volta e le successive;
- se la pagina si ricarica da sola o si chiude: vuol dire che la memoria non basta;
- pulsanti tagliati, coperti o difficili da toccare;
- se l'installazione riesce e se l'app installata parte in orizzontale;
- per le foto: secondi tra lo scatto e l'elenco delle carte, quante carte erano nella foto, quante sono state trovate e quante sbagliate. Se la lettura si blocca o la pagina si ricarica, conviene riprovare con meno carte nella foto e annotarlo.

## 5. Se qualcosa non va

| Problema | Soluzione |
|---|---|
| "Manca la build di phase.rs" | `npm run setup:phase` |
| `setup:phase` chiede di accedere a GitHub | `gh auth login`, poi di nuovo `npm run setup:phase` |
| `setup:phase` avvia una compilazione | La build pronta non c'è più: GitHub la conserva 90 giorni. Ricompilarla richiede da mezz'ora a un'ora, e il permesso di scrittura sul repository |
| I test falliscono perché manca Chrome | Installare Google Chrome. L'app funziona anche senza |
| Il download di `vendor/phase` non finisce mai | Clonare senza `--recurse-submodules`: altrimenti Git scarica tutta la storia di phase.rs, più di 1,5 GB. `setup:phase` prende solo ciò che serve |
| Il telefono non apre la pagina | Con `npm run dev -- --host`: controllare che non sia su una rete per ospiti, dietro una VPN o sui dati mobili, e che il firewall del computer consenta le connessioni a Node |
| `npm run android` dice che manca Java o l'SDK di Android | Installare Android Studio e aprirlo una volta, così scarica l'SDK. Se sono in cartelle diverse da quelle solite, indicarle in `JAVA_HOME` e `ANDROID_HOME` |
| L'app Android dice che la porta 28417 è occupata | Un'altra app del telefono la usa: chiuderla e riaprire |
| `npm run phone` dice che manca cloudflared | `brew install cloudflared`, o lo si scarica dal sito di Cloudflare |

I comandi disponibili e la struttura del progetto sono nel [README](README.md).
