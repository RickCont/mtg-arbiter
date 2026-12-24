// La fotocamera dell'app Android (android/app/src/main/java/app/arbiter/MainActivity.kt). L'app dà alla pagina
// l'oggetto arbiterAndroid: la pagina manda "camera", l'app risponde una volta sola con un Answer in JSON.
import type { TextLine } from "../../domain/cardRecognition.ts";
import type { CardCamera } from "../../ports/CardCamera.ts";

export interface AndroidChannel {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

/** Le righe lette, o chiusa senza una foto, o perché non si è letta. */
type Answer = { readonly lines: readonly TextLine[] } | { readonly closed: true } | { readonly error: string };

/** Undefined fuori dall'app Android: nel browser la fotocamera la apre la pagina. */
export function androidCamera(channel = (globalThis as { arbiterAndroid?: AndroidChannel }).arbiterAndroid): CardCamera | undefined {
  if (!channel) return undefined;
  return {
    scan: () =>
      new Promise((resolve, reject) => {
        channel.onmessage = ({ data }) => {
          channel.onmessage = null;
          const answer = JSON.parse(data) as Answer;
          if ("error" in answer) reject(new Error(answer.error));
          else resolve("lines" in answer ? answer.lines : undefined);
        };
        channel.postMessage("camera");
      }),
  };
}
