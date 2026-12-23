// Scarica in src/adapters/ocr/models i modelli di PaddleOCR usati per leggere le foto, alle revisioni fissate qui,
// e ne controlla l'impronta. I modelli sono già nel repository: lo script serve a ricrearli o a cambiarli.
// Uso: node scripts/ocr/models.ts
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";

const MODELS = path.resolve(import.meta.dirname, "../../src/adapters/ocr/models");
const HUB = "https://huggingface.co/PaddlePaddle";

/** Modelli ONNX ufficiali di PaddleOCR 3.x, licenza Apache 2.0. */
const FILES = [
  // Trova le righe di testo. La variante tiny è la più leggera: la small legge un po' meglio, ma è 3-5 volte più lenta.
  { file: "det.onnx", repo: "PP-OCRv6_tiny_det_onnx", revision: "2ba1506c0380b8f0b03dd142459aac66d4421f6c", source: "inference.onnx",
    sha256: "193bab7a04fca699a6c82e6abb5b81bdb28177f0abd4062552b04908dafb19f8" },
  // Legge ogni riga trovata.
  { file: "rec.onnx", repo: "PP-OCRv6_tiny_rec_onnx", revision: "2612ab37152ae0a677521bae4e1e3d4fb4cf7c30", source: "inference.onnx",
    sha256: "9ef676d6ed3c88256a2d92c640c44f25b0c40947e111b14b8be8f594091563e6" },
  // I caratteri che il modello rec.onnx sa leggere, uno per riga, estratti da character_dict nella sua configurazione.
  { file: "dict.txt", repo: "PP-OCRv6_tiny_rec_onnx", revision: "2612ab37152ae0a677521bae4e1e3d4fb4cf7c30", source: "inference.yml",
    sha256: "34d139222b6e8d84830f57476e39f01e76be3baffde3e9df75a079e251140598" },
  // Dice se una riga è capovolta: le carte degli avversari, fotografate dall'altra parte del tavolo.
  { file: "orientation.onnx", repo: "PP-LCNet_x0_25_textline_ori_onnx", revision: "aea1f18d97338aaf84b463f90192f2820524a00a", source: "inference.onnx",
    sha256: "94a6a0a0425f2b5f08b5df72086f2d72abe40f1d22f6d12d2cd83674f11f2ff3" },
];

/** La lista character_dict di inference.yml: una voce per riga, tra apici o meno, come la scrive PaddleOCR. */
function characters(yaml: string): string {
  const lines = yaml.split("\n");
  const start = lines.findIndex((line) => line.trim() === "character_dict:");
  if (start < 0) throw new Error("character_dict non trovato in inference.yml");
  const entries: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const item = /^ {2}- (.*)$/.exec(line)?.[1];
    if (item === undefined) break;
    if (item.startsWith("'") && item.endsWith("'")) entries.push(item.slice(1, -1).replaceAll("''", "'"));
    else if (item.startsWith('"') && item.endsWith('"')) entries.push(JSON.parse(item));
    else entries.push(item);
  }
  return entries.join("\n");
}

for (const { file, repo, revision, source, sha256 } of FILES) {
  const url = `${HUB}/${repo}/resolve/${revision}/${source}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const downloaded = Buffer.from(await response.arrayBuffer());
  const content = source.endsWith(".yml") ? Buffer.from(characters(downloaded.toString("utf8"))) : downloaded;
  const actual = createHash("sha256").update(content).digest("hex");
  if (actual !== sha256) throw new Error(`${file}: impronta ${actual}, attesa ${sha256}`);
  writeFileSync(path.join(MODELS, file), content);
  console.log(`${file}: ${(content.length / 1e6).toFixed(1)} MB da ${repo}@${revision.slice(0, 7)}`);
}
