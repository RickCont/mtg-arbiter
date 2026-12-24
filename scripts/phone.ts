// npm run phone: l'app sul telefono come la userà chi gioca, installabile e con il service worker, che chiedono https.
// Costruisce l'app, la serve com'è con vite preview e la pubblica con un tunnel temporaneo di Cloudflare: un indirizzo
// https a caso, valido finché lo script resta aperto. Si chiude con Ctrl+C. Istruzioni in INSTALL.md.
// Mai il server di sviluppo: chiunque avesse l'indirizzo potrebbe leggere i file del computer.
import { spawn } from "node:child_process";
import { renderUnicodeCompact } from "uqr";
import { build, preview } from "vite";

const TUNNEL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

await build({ logLevel: "warn" });
const server = await preview({
  logLevel: "warn",
  preview: { host: "127.0.0.1", port: 4173, allowedHosts: [".trycloudflare.com"] },
});
const local = server.resolvedUrls!.local[0]!;
console.log(`\nL'app è servita su ${local}. Apertura del tunnel…`);

const tunnel = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", local], { stdio: ["ignore", "ignore", "pipe"] });
let log = "";
let shown = false;
tunnel.stderr.on("data", (chunk: Buffer) => {
  log += chunk;
  const url = TUNNEL.exec(log)?.[0];
  if (!url || shown) return;
  shown = true;
  console.log(`\n${renderUnicodeCompact(url)}\n`);
  console.log(`Sul telefono, in orizzontale: ${url}`);
  console.log("L'app scarica circa 74 MB dal computer, conviene il Wi-Fi. Quando sotto l'elenco delle carte dice che funziona");
  console.log("anche senza il computer, questo comando si può fermare.");
  console.log("Ogni avvio di npm run phone dà un indirizzo nuovo, e per il telefono è un'altra app. I dati di quelle vecchie restano in Chrome:");
  console.log("si cancellano da Impostazioni → Impostazioni sito → Tutti i siti. Ctrl+C per chiudere.\n");
});

async function close(code: number): Promise<never> {
  tunnel.kill();
  await server.close();
  process.exit(code);
}

tunnel.on("error", async () => {
  console.error("\nManca cloudflared. Su macOS: brew install cloudflared. Altrimenti: INSTALL.md, sezione 4.");
  await close(1);
});
tunnel.on("exit", async (code) => {
  if (code === null) return; // chiuso da noi
  console.error(`\nIl tunnel si è chiuso (codice ${code}):\n${log.slice(-2000)}`);
  await close(1);
});
// Ctrl+C, o il terminale chiuso: il tunnel non deve restare aperto da solo.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => void close(0));
