# Misurare memoria e tempi su un telefono

La memoria è il rischio principale dell'app su un telefono: una partita fa girare il motore di phase.rs e la sua UI nella stessa pagina. Questa procedura dice quanta ne usa, in quale momento, e se il telefono chiude la pagina perché non basta.

Servono un computer con l'app installata ([INSTALL.md](INSTALL.md)), il telefono e un cavo USB. Le prove sono due: una veloce, che basta quasi sempre, e una dettagliata, per capire che cosa occupa la memoria.

Su Android c'è anche una prova automatica, `npm run phone:profile` (sezione 2): guida l'app dal computer e misura memoria, CPU e GPU. È provata su un Galaxy S23 con Samsung Internet. Le prove a mano e la parte su iPhone non sono ancora state fatte su un telefono vero: se qualcosa ha un nome diverso, annotarlo.

## 1. Preparare la prova

1. Sul computer, `npm run phone`, poi l'app installata sul telefono come nella sezione 4 di [INSTALL.md](INSTALL.md). È la build vera, quella che userà chi gioca: `npm run dev` è più lenta e usa più memoria.
2. Chiudere le altre app e le altre schede del browser: la memoria libera dipende anche da loro.
3. Preparare due board e usare sempre quelli, per confrontare le misure:
   - **piccolo:** lo scenario della sezione 3 di [INSTALL.md](INSTALL.md), con 4 giocatori;
   - **grande:** una partita vera, con 4 giocatori e almeno 40 carte sul Battlefield, comandanti compresi. Conviene fotografare il Builder, per rifarlo uguale.

Per ogni prova si annota la tabella della sezione 4.

## 2. Android, con Chrome o Samsung Internet

Samsung Internet è costruito su Chromium, come Chrome: gli strumenti sono gli stessi. Nei comandi il suo processo si chiama `com.sec.android.app.sbrowser`.

### Collegare il telefono

1. Sul telefono: **Impostazioni** → **Info sul telefono** → toccare 7 volte **Numero build** (sui Samsung è dentro **Informazioni software**). Compare **Opzioni sviluppatore**, in fondo alle Impostazioni: lì attivare **Debug USB**.
2. Collegare il cavo e, sul telefono, consentire il debug al computer.
3. Sul computer installare gli strumenti di Android: `brew install --cask android-platform-tools`. `adb devices` deve elencare il telefono con la parola `device`.
4. In Chrome sul computer aprire `chrome://inspect/#devices`, con **Discover USB devices** attivo. Aprendo l'app sul telefono, compare nell'elenco, sotto il nome del browser: **inspect** apre DevTools sulla pagina del telefono. Se Samsung Internet non compare, la prova dettagliata si fa con Chrome sul telefono; la prova veloce funziona comunque.

### Prova automatica

Con il telefono collegato e l'app aperta e in primo piano (indirizzo di `npm run phone`), in un altro terminale:

```sh
npm run phone:profile
```

Lo script, `scripts/phone/profile.ts`, si collega al browser come DevTools e usa solo la scheda dell'app:

1. salva il board del telefono in un file temporaneo (ne stampa il percorso) e mette quello di prova della sezione 6.7 di [ARCHITECTURE_NOTES.md](ARCHITECTURE_NOTES.md): 4 giocatori, 48 carte;
2. tiene il Builder fermo 10 secondi, tocca **Avvia simulazione**, aspetta il tavolo, poi tiene la partita ferma 20 secondi;
3. ogni mezzo secondo legge dal telefono, con `adb`, la memoria e il tempo di CPU di ogni processo del browser e il carico della GPU;
4. alla fine rimette il board del telefono e ricarica la pagina.

Stampa i tempi, la memoria al picco in ogni fase, la memoria del motore WASM e lo heap JavaScript di ogni worker, la CPU e la GPU con l'app ferma. La CPU è in percentuale di un core: 100% vuol dire un core sempre occupato. Le opzioni provano la grafica di phase.rs senza toccare le impostazioni del telefono, e alla fine le preferenze tornano com'erano:

| Opzione | Effetto |
|---|---|
| `--vfx minimal` (o `reduced`, `full`) | la qualità degli effetti di phase.rs; `minimal` ferma lo sfondo 3D |
| `--reduced-motion` | come se il telefono chiedesse meno animazioni (**Rimuovi animazioni** nelle impostazioni di accessibilità) |
| `--mute` | musica spenta |

Per esempio `npm run phone:profile -- --reduced-motion --mute`. Non si misura la banda della memoria né la corrente della batteria: i contatori dell'hardware chiedono un telefono con i permessi di root, e la batteria con il cavo collegato si sta caricando. CPU e GPU sono il segno più fedele del consumo che si può leggere.

### Prova veloce: la memoria vera dei processi

È il numero che decide se Android chiude la pagina. In un terminale del computer:

```sh
while true; do date +%T; adb shell dumpsys meminfo | grep -iE "chrome|sbrowser|sandboxed|privileged"; sleep 2; done | tee memoria.txt
```

Ogni 2 secondi stampa la memoria (PSS, in KB) dei processi del browser. Quello della pagina si chiama `sandboxed_process` o `privileged_process`: è quello che cresce quando si avvia la simulazione. Con la stampa in corso:

1. aprire l'app e aspettare il Builder;
2. toccare **Avvia simulazione** e aspettare il tavolo pronto;
3. fare qualche azione: lanciare una magia, passare la priorità;
4. **Modifica board**, poi di nuovo **Avvia simulazione**;
5. leggere una foto con il pulsante della fotocamera, accanto ad **Avvia simulazione**.

Poi Ctrl+C. In `memoria.txt` restano tutte le misure: per ogni passo serve il valore più alto del processo della pagina.

In un secondo terminale, durante la stessa prova, si vede se Android chiude qualcosa per mancanza di memoria:

```sh
adb logcat -v time | grep -iE "lowmemorykiller|lmkd|renderer.*(crash|kill)|OutOfMemory"
```

Una riga che compare mentre la pagina si ricarica da sola vuol dire che la memoria non bastava.

### Prova dettagliata: che cosa occupa la memoria

In DevTools, aperto da `chrome://inspect`:

1. **Andamento nel tempo:** menu **⋮** → **More tools** → **Performance monitor**. Mostra la memoria JavaScript (JS heap) e il processore mentre si usa l'app. Annotare il valore più alto durante la costruzione del board e a tavolo pronto.
2. **Registrazione di un avvio:** scheda **Performance**, attivare **Memory**, avviare la registrazione, toccare **Avvia simulazione**, fermarla a tavolo pronto. Il grafico mostra quando arriva il picco e cosa stava facendo la pagina: costruzione nel worker, caricamento della UI, prime immagini. Salvarla con **Save profile**: è un file che posso leggere.
3. **Che cosa c'è in memoria:** scheda **Memory**, **Heap snapshot**, **Take snapshot**, a tavolo pronto. In alto si sceglie di chi: la pagina, l'iframe della partita, o il worker del motore di phase.rs. La memoria del motore è un unico grande `ArrayBuffer` (la memoria del WebAssembly). Anche lo snapshot si può salvare. Va fatto per ultimo, perché a sua volta occupa molta memoria e può far chiudere la pagina.

DevTools aperto aggiunge un po' di memoria: i numeri della prova veloce, con DevTools chiuso, sono quelli da confrontare.

## 3. iPhone, con Safari

Serve un Mac.

1. Sull'iPhone: **Impostazioni** → **App** → **Safari** → **Avanzate** → attivare **Web Inspector**.
2. Sul Mac: Safari → **Impostazioni** → **Avanzate** → attivare **Mostra funzionalità per sviluppatori web**.
3. Collegare il cavo e, se richiesto, autorizzare il Mac sull'iPhone.
4. Aprire l'app sull'iPhone, poi sul Mac il menu **Sviluppo** → nome dell'iPhone → la pagina dell'app. Si apre Web Inspector.
5. Scheda **Timelines**: attivare la traccia **Memory**, avviare la registrazione, fare i cinque passi della prova veloce di Android, fermarla. Il grafico divide la memoria tra JavaScript, immagini, livelli grafici e pagina: annotare il picco di ognuno e il totale.

Su iPhone il limite per una pagina è più basso che su Android e, quando lo supera, Safari la ricarica da sola con il messaggio "Si è verificato un problema ripetutamente". Annotare in quale passo succede.

## 4. Cosa annotare

Una volta per telefono:

- modello, memoria del telefono (in **Info sul telefono**), versione di Android o iOS, browser;
- spazio occupato dall'app. Su Android: Chrome → **⋮** → **Impostazioni** → **Impostazioni sito** → **Tutti i siti** → l'indirizzo dell'app; con Samsung Internet, nelle sue impostazioni, alla voce che gestisce i dati dei siti web. Su iPhone: **Impostazioni** → **App** → **Safari** → **Avanzate** → **Dati dei siti web**.

Per ogni board:

| Passo | Tempo | Memoria della pagina, picco | Note |
|---|---|---|---|
| App aperta, Builder pronto | | | |
| Avvia simulazione → tavolo pronto, la prima volta | | | |
| Qualche azione | | | |
| Modifica board → secondo avvio | | | |
| Una foto letta | | | |

Nelle note: se la pagina si è ricaricata o chiusa, e le righe di `logcat` di quel momento.

I file da mandarmi sono `memoria.txt`, le registrazioni della scheda Performance o di Timelines e, se fatti, gli heap snapshot. Per confronto, con 4 giocatori e 48 carte: sul Galaxy S23 il processo dell'app arriva a circa 0,5 GB durante la costruzione e a 0,55-0,6 GB durante la partita; su questo Mac la pagina arriva a circa 1,1 GB e tra 1,5 e 1,8 GB (sezione 6.7 di [ARCHITECTURE_NOTES.md](ARCHITECTURE_NOTES.md)).
