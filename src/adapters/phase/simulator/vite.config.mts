// Build della UI di phase.rs per l'app: importa la sua configurazione e la modifica in memoria,
// senza toccare i suoi file. La esegue GitHub Actions da vendor/phase/client.
import path from "node:path";
import upstream from "../../../../vendor/phase/client/vite.config";

const OURS = import.meta.dirname;
const CLIENT = path.resolve(OURS, "../../../../vendor/phase/client");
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
  config.build = { ...config.build, reportCompressedSize: false };
  return config;
};
