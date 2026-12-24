// Legge il testo di una foto con PaddleOCR: in un worker, perché i modelli tengono occupato il processore per secondi.
import * as ort from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { PaddleOcrService, type PaddleOcrProgressEvent, parseRecognitionDictionary } from "paddleocr";
import type { TextLine } from "../../domain/cardRecognition.ts";
import type { ReadingProgress } from "../../ports/PhotoReader.ts";
import detection from "./models/det.onnx?url";
import dictionary from "./models/dict.txt?url";
import orientation from "./models/orientation.onnx?url";
import recognition from "./models/rec.onnx?url";

export type OcrMessage = ({ type: "progress" } & ReadingProgress) | { type: "lines"; lines: TextLine[] } | { type: "failure"; message: string };

/** Il lato più lungo della foto letta: le foto dei telefoni sono di solito 4032x3024, oltre la memoria non basterebbe. */
const MAX_SIDE = 4096;
/**
 * E quello dell'immagine in cui si cercano le righe, poi lette sulla foto intera. I titoli delle carte su un tavolo
 * fotografato da seduti sono alti una ventina di pixel: a 2560 se ne perdono molti, a 3200 pochi, e il tempo cresce col quadrato.
 */
const DETECTION_SIDE = 3200;
/** I caratteri delle carte in inglese: il modello conosce anche il cinese, e nelle macchie ne vedrebbe. */
const CHARACTERS = [..." !\"&'(),-./0123456789:;?ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzàáâäéèêíóöúûüñÆæ—’"];

ort.env.wasm.numThreads = 1; // più thread richiedono l'isolamento cross-origin: ARCHITECTURE_NOTES.md, sezione 12
ort.env.wasm.wasmPaths = { wasm };

/**
 * Quello che paddleocr usa di onnxruntime. Apre i modelli senza opzioni, e allora ognuno scrive nella console come
 * errori degli avvisi innocui sul modo in cui è stato convertito: qui si chiede di scrivere solo gli errori veri.
 */
const runtime = {
  Tensor: ort.Tensor,
  InferenceSession: { create: (model: ArrayBuffer) => ort.InferenceSession.create(model, { logSeverityLevel: 3 }) },
};

const post = (message: OcrMessage) => self.postMessage(message);

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Il lettore delle foto non si è scaricato: ${response.status}`);
  return response.arrayBuffer();
}

/** La foto diritta (i telefoni salvano l'orientamento a parte), ridotta se serve, come pixel RGBA. */
async function pixels(photo: Blob) {
  const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("Questo file non si apre come foto.");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { image: { width, height, data: new Uint8Array(context.getImageData(0, 0, width, height).data.buffer) }, scale };
}

/** Cercare le righe è circa un terzo del lavoro, leggerle il resto. */
function progress(event: PaddleOcrProgressEvent): ReadingProgress {
  if (event.type === "det") return { stage: "reading", fraction: { preprocess: 0.05, infer: 0.15, postprocess: 0.3 }[event.stage] };
  const { current, total } = event.progress;
  return { stage: "reading", fraction: 0.3 + (0.7 * current) / Math.max(total, 1) };
}

self.onmessage = async ({ data: photo }: MessageEvent<Blob>) => {
  try {
    post({ type: "progress", stage: "preparing", fraction: 0 });
    const [{ image, scale }, det, rec, characters, ori] = await Promise.all([
      pixels(photo), download(detection), download(recognition), fetch(dictionary).then((response) => response.text()), download(orientation),
    ]);
    const ocr = await PaddleOcrService.createInstance({
      ort: runtime as never, // i tipi di onnxruntime-web e quelli che si aspetta paddleocr non coincidono per poco
      modelPreset: "PP-OCRv6_tiny",
      detection: { modelBuffer: det },
      recognition: { modelBuffer: rec, charactersDictionary: parseRecognitionDictionary(characters) },
      // Le carte degli avversari, fotografate dall'altra parte del tavolo, sono capovolte.
      textlineOrientation: { modelBuffer: ori, threshold: 0.9 },
    });
    post({ type: "progress", stage: "reading", fraction: 0 });
    const results = await ocr.recognize(image, {
      detection: { maxSideLength: DETECTION_SIDE, limitType: "max" },
      ordering: { sortByReadingOrder: false },
      charWhiteList: CHARACTERS,
      onProgress: (event) => post({ type: "progress", ...progress(event) }),
    });
    // Le righe stanno dove sono nella foto intera, anche se è stata ridotta.
    const pixel = (value: number) => Math.round(value / scale);
    post({
      type: "lines",
      lines: results.map(({ text, confidence, box }) =>
        ({ text, confidence, box: { x: pixel(box.x), y: pixel(box.y), width: pixel(box.width), height: pixel(box.height) } })),
    });
  } catch (error) {
    post({ type: "failure", message: error instanceof Error ? error.message : String(error) });
  }
};
