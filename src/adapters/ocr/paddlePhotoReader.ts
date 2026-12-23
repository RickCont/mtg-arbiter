import type { PhotoReader } from "../../ports/PhotoReader.ts";
import type { OcrMessage } from "./ocrWorker.ts";

/** Legge le foto con PaddleOCR, nel browser. Modelli e motore, circa 22 MB, si scaricano alla prima foto. */
export const paddlePhotoReader: PhotoReader = {
  async read(photo, { signal, onProgress } = {}) {
    signal?.throwIfAborted();
    // Il worker si chiude comunque vada: aperto, terrebbe occupate qualche centinaio di MB.
    const worker = new Worker(new URL("./ocrWorker.ts", import.meta.url), { type: "module" });
    try {
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<OcrMessage>) => {
          if (data.type === "progress") onProgress?.({ stage: data.stage, fraction: data.fraction });
          else if (data.type === "lines") resolve(data.lines);
          else reject(new Error(data.message));
        };
        worker.onerror = ({ message }) => reject(new Error(message || "Il lettore delle foto non si è avviato."));
        signal?.addEventListener("abort", () => reject(signal.reason));
        worker.postMessage(photo);
      });
    } finally {
      worker.terminate();
    }
  },
};
