// npm run android: costruisce l'app Android nativa e la installa sul telefono collegato con il cavo USB. Il board salvato
// sul telefono resta. Istruzioni in INSTALL.md, sezione 4.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "vite";
import { adb } from "./phone/devtools.ts";

const ANDROID = path.join(import.meta.dirname, "../android");
const APK = path.join(ANDROID, "app/build/outputs/apk/debug/app-debug.apk");

/** Una cartella indicata nell'ambiente, o la prima che esiste tra quelle solite. */
function folder(variable: string, what: string, ...usual: string[]): string {
  const found = [process.env[variable], ...usual].find((folder) => folder && existsSync(folder));
  if (found) return found;
  console.error(`Manca ${what}: installare Android Studio, o indicare la cartella in ${variable}=…`);
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: folder("JAVA_HOME", "Java", "/Applications/Android Studio.app/Contents/jbr/Contents/Home", "/opt/android-studio/jbr"),
  ANDROID_HOME: folder("ANDROID_HOME", "l'SDK di Android", path.join(os.homedir(), "Library/Android/sdk"), path.join(os.homedir(), "Android/Sdk")),
};

await build({ logLevel: "warn" });
const gradle = spawnSync("./gradlew", ["--quiet", "--no-daemon", "testDebugUnitTest", "assembleDebug"], { cwd: ANDROID, env, stdio: "inherit" });
if (gradle.status !== 0) process.exit(gradle.status ?? 1);

try {
  adb("install", "-r", APK);
  adb("shell", "am start -n app.arbiter/.MainActivity");
  console.log("Installata e aperta sul telefono.");
} catch {
  console.error(`Non installata. Collegare un telefono solo, con il debug USB attivo, e riprovare. L'APK è pronto: ${APK}`);
  process.exit(1);
}
