# MTG Stack Analyzer

Web app per costruire un board di Commander e giocarlo con [phase.rs](https://github.com/phase-rs/phase), controllando tutti i giocatori. Il piano di sviluppo è in [PLAN.md](PLAN.md), l'integrazione con phase.rs in [ARCHITECTURE_NOTES.md](ARCHITECTURE_NOTES.md).

## Avvio

Servono Node.js 24 o successivo, Google Chrome (per i test) e la [CLI di GitHub](https://cli.github.com), autenticata con `gh auth login`.

```sh
npm install
npm run setup:phase   # scarica la build di phase.rs registrata nel repository: qualche minuto
npm run dev
```

L'interfaccia è pensata per un telefono in orizzontale: nel browser del computer conviene provarla in modalità responsive, a 844x390.

I passi completi per un nuovo computer, la prova da un telefono e i problemi più comuni sono in [INSTALL.md](INSTALL.md); come misurare memoria e tempi sul telefono in [PROFILING.md](PROFILING.md).

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm run dev` | Avvia l'app in locale |
| `npm run android` | Costruisce l'app Android nativa e la installa sul telefono collegato: istruzioni in [INSTALL.md](INSTALL.md) |
| `npm run phone` | Porta la build dell'app sul telefono, in https, per installarla: istruzioni in [INSTALL.md](INSTALL.md) |
| `npm test` | Esegue tutti i test: un paio di minuti |
| `npm run test:app` | Esegue solo quelli della nostra app, nel dominio e nel browser: una ventina di secondi |
| `npm run test:phase` | Esegue solo quelli con gli adapter veri: costruzione delle partite, contract test, smoke test, elenco delle carte e lettura delle foto |
| `npm run lint` | Controlla il codice e i confini tra i livelli |
| `npm run typecheck` | Controlla i tipi |
| `npm run setup:phase` | Installa la versione di phase.rs registrata nel repository |
| `npm run update:phase` | Porta phase.rs all'ultimo commit |

## Aggiornare phase.rs

`npm run update:phase` porta all'ultimo commit; `npm run update:phase -- v0.148.0` a un commit, tag o ramo preciso. Il comando:

1. scarica il nuovo commit in `vendor/phase` e controlla che le patch di `patches/` si applichino;
2. fa compilare motore, dati carte e UI da GitHub Actions: circa mezz'ora;
3. scarica il risultato in `.phase/`, ne ricava l'elenco delle carte per la ricerca ed esegue contract test e smoke test;
4. se tutto passa, registra la nuova versione in un commit separato.

Se un passaggio non riesce, resta in uso la versione precedente. Per riprovare va indicato lo stesso commit, per esempio `npm run update:phase -- 5015f3e`: riprende la compilazione in corso, o riusa ciò che è già compilato. Senza commit si passa all'ultimo, che nel frattempo può essere cambiato.

La build contiene anche alcuni file nostri: quelli in `src/adapters/phase/simulator`, le patch e il workflow. Dopo averli modificati servono un commit, `git push` e `npm run setup:phase`.

## Struttura

- `src/domain`: regole dell'app, TypeScript puro.
- `src/ports`: interfacce di cui l'app ha bisogno.
- `src/adapters/phase`: unica cartella che può importare da phase.rs.
- `src/adapters/storage`: salva il board nel browser.
- `src/adapters/pwa`: registra il service worker e dice se l'app è già tutta sul dispositivo.
- `src/adapters/ocr`: legge il testo delle foto con PaddleOCR, nel browser. I modelli sono in `models`; `scripts/ocr/models.ts` li riscarica.
- `src/adapters/android`: la fotocamera dell'app Android, quando la pagina gira lì dentro.
- `src/ui`: interfaccia. Usa dominio e porte, mai gli adapter.
- `src/main.tsx`: collega gli adapter alla UI.
- `android`: l'app Android nativa, in Kotlin: una WebView con i file di `dist`, il server che glieli dà, la fotocamera e ML Kit.
- `scripts/phase`: aggiornamento di phase.rs ed elenco delle carte.
- `static`, `scripts/pwa`: manifest, icone e service worker dell'app installabile. Stanno fuori da `public`, che è la build di phase.rs.
- `vendor/phase`: phase.rs, da non modificare a mano.
