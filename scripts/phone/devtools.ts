// Il browser del telefono, collegato con il cavo USB: adb e il protocollo di DevTools, lo stesso di chrome://inspect.
// Serve a scripts/phone/profile.ts. Istruzioni in PROFILING.md.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** adb di Homebrew, quello di Android Studio, o quello indicato in ADB=…. */
const ADB = process.env.ADB
  ?? ["/opt/homebrew/bin/adb", "/usr/local/bin/adb", path.join(os.homedir(), "Library/Android/sdk/platform-tools/adb")].find(existsSync)
  ?? "adb";
const PORT = 9333;
/** Il socket di DevTools di ogni browser, e il pacchetto Android a cui appartengono i suoi processi. */
const BROWSERS = [
  { name: "Samsung Internet", socket: "Terrace_devtools_remote", app: "com.sec.android.app.sbrowser" },
  { name: "Chrome", socket: "chrome_devtools_remote", app: "com.android.chrome" },
];
export type Browser = (typeof BROWSERS)[number];

export function adb(...args: string[]): string {
  return execFileSync(ADB, args, { encoding: "utf8" });
}

/** Un comando della shell del telefono che stampa a lungo, come un campionamento. */
export function adbStream(command: string): ChildProcess {
  return spawn(ADB, ["shell", command], { stdio: ["ignore", "pipe", "inherit"] });
}

/** Controlla il telefono e porta sul computer il socket di DevTools del browser aperto. */
export function connectBrowser(): Browser {
  let devices: string;
  try {
    devices = adb("devices");
  } catch {
    throw new Error("adb non trovato: installare gli Android platform-tools (PROFILING.md), o indicarlo in ADB=…");
  }
  if (/\tunauthorized/.test(devices)) throw new Error("Sul telefono toccare Consenti, nella richiesta del debug USB");
  if (!/\tdevice\b/.test(devices)) throw new Error("Nessun telefono: collegarlo con il cavo e attivare il debug USB");
  const sockets = adb("shell", "cat /proc/net/unix");
  const browser = BROWSERS.find(({ socket }) => sockets.includes(`@${socket}`));
  if (!browser) throw new Error("Il browser non ha il debug attivo: aprire l'app sul telefono");
  adb("forward", `tcp:${PORT}`, `localabstract:${browser.socket}`);
  return browser;
}

export function disconnectBrowser(): void {
  adb("forward", "--remove", `tcp:${PORT}`);
}

type Message = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
  sessionId?: string;
};
type Listener = (params: Record<string, unknown>, sessionId?: string) => void;

/** Una scheda, con le sessioni dei suoi worker: ognuna ha il suo sessionId. */
export class Tab {
  private next = 0;
  private readonly waiting = new Map<number, (message: Message) => void>();
  private readonly listeners = new Map<string, Listener[]>();

  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(String(data)) as Message;
      if (message.id !== undefined) this.waiting.get(message.id)?.(message);
      else for (const listener of this.listeners.get(message.method ?? "") ?? []) listener(message.params ?? {}, message.sessionId);
    });
  }

  static async open(url: string): Promise<Tab> {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve);
      socket.addEventListener("error", () => reject(new Error(`DevTools non risponde su ${url}`)));
    });
    return new Tab(socket);
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, ({ result, error }) => {
        this.waiting.delete(id);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result as T);
      });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  async evaluate<T>(expression: string, sessionId?: string): Promise<T> {
    const { result, exceptionDetails } = await this.send<{ result: { value: T }; exceptionDetails?: { text: string } }>(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  }

  on(method: string, listener: Listener): void {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]);
  }

  close(): void {
    this.socket.close();
  }
}

type Target = { type: string; url: string; webSocketDebuggerUrl: string };

/**
 * La scheda dell'app in primo piano: un indirizzo di npm run phone, visibile. Il browser elenca anche le schede degli
 * indirizzi vecchi, ancora aperte.
 */
export async function openAppTab(): Promise<Tab> {
  const targets = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as Target[];
  let behind = false;
  for (const { type, url, webSocketDebuggerUrl } of targets) {
    if (type !== "page" || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\//.test(url)) continue;
    const tab = await Tab.open(webSocketDebuggerUrl);
    try {
      const state = await tab.evaluate<string>(`document.querySelector(".builder") ? document.visibilityState : "other"`);
      if (state === "visible") return tab;
      behind ||= state === "hidden";
    } catch {
      // una scheda che non risponde non è quella in primo piano
    }
    tab.close();
  }
  throw new Error(behind
    ? "L'app è aperta ma non in primo piano: portarla davanti, con lo schermo acceso e sbloccato"
    : "L'app non è aperta sul telefono: aprirla, con l'indirizzo dato da npm run phone");
}
