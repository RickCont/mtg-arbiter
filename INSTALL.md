# Installare e provare il progetto su un nuovo dispositivo

Il progetto si installa su un computer. Su un telefono non si installa niente: il browser apre l'app che gira sul computer.

## 1. Preparare il computer

Provato su macOS. Su Linux i comandi sono gli stessi; su Windows serve WSL, perché gli script usano una shell Unix. Nessuno dei due è stato provato.

Servono circa 1,5 GB liberi e questi programmi:

| Programma | A cosa serve |
|---|---|
| [Node.js](https://nodejs.org) 24 o successivo | Avvia l'app |
| [Git](https://git-scm.com) | Scarica il progetto |
| [CLI di GitHub](https://cli.github.com) e un account GitHub | Scarica la build di phase.rs |
| [Google Chrome](https://www.google.com/chrome) | Esegue i test |

Su macOS, con [Homebrew](https://brew.sh):

```sh
brew install node git gh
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

1. Collegare telefono e computer alla stessa rete Wi-Fi.
2. Sul computer avviare `npm run dev -- --host`. Se macOS chiede di accettare connessioni in entrata, consentire.
3. Sul telefono, in orizzontale, aprire l'indirizzo indicato come `Network`, per esempio `http://192.168.1.20:5173`.
4. Ripetere la prova a mano della sezione 3.

Finché il comando è attivo, chiunque sia sulla stessa rete può aprire l'app. Si ferma con Ctrl+C.

Il punto delicato è la memoria: sul computer una partita arriva a circa 1,3 GB, e su un telefono vero l'app non è ancora stata provata. Conviene annotare:

- modello del telefono e browser;
- secondi tra **Avvia simulazione** e il tavolo pronto;
- se la pagina si ricarica da sola o si chiude: vuol dire che la memoria non basta;
- pulsanti tagliati, coperti o difficili da toccare.

## 5. Se qualcosa non va

| Problema | Soluzione |
|---|---|
| "Manca la build di phase.rs" | `npm run setup:phase` |
| `setup:phase` chiede di accedere a GitHub | `gh auth login`, poi di nuovo `npm run setup:phase` |
| `setup:phase` avvia una compilazione | La build pronta non c'è più: GitHub la conserva 90 giorni. Ricompilarla richiede da mezz'ora a un'ora, e il permesso di scrittura sul repository |
| I test falliscono perché manca Chrome | Installare Google Chrome. L'app funziona anche senza |
| Il download di `vendor/phase` non finisce mai | Clonare senza `--recurse-submodules`: altrimenti Git scarica tutta la storia di phase.rs, più di 1,5 GB. `setup:phase` prende solo ciò che serve |
| Il telefono non apre la pagina | Controllare che non sia su una rete per ospiti, dietro una VPN o sui dati mobili, e che il firewall del computer consenta le connessioni a Node |

I comandi disponibili e la struttura del progetto sono nel [README](README.md).
