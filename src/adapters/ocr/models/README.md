# Modelli per leggere le foto

I modelli ONNX ufficiali di [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) 3.x, pubblicati da PaddlePaddle su Hugging Face con licenza Apache 2.0 (testo in [LICENSE](LICENSE)). Non sono stati modificati. `scripts/ocr/models.ts` li riscarica alle revisioni indicate e ne controlla l'impronta SHA-256.

| File | Cosa fa | Da |
|---|---|---|
| `det.onnx` | trova le righe di testo nella foto | [PP-OCRv6_tiny_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_det_onnx) @ `2ba1506`, `inference.onnx` |
| `rec.onnx` | legge ogni riga trovata | [PP-OCRv6_tiny_rec_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx) @ `2612ab3`, `inference.onnx` |
| `dict.txt` | i caratteri che `rec.onnx` sa leggere, uno per riga | la lista `character_dict` di `inference.yml`, stesso repository e revisione |
| `orientation.onnx` | dice se una riga è capovolta | [PP-LCNet_x0_25_textline_ori_onnx](https://huggingface.co/PaddlePaddle/PP-LCNet_x0_25_textline_ori_onnx) @ `aea1f18`, `inference.onnx` |

Stanno nel repository, come il resto dell'app, perché `npm run dev` e la build funzionino senza scaricare niente. Nel browser si scaricano alla prima foto, insieme al motore di onnxruntime-web: circa 22 MB, che poi il service worker conserva.

Perché proprio questi, e come leggono le foto di carte vere, è scritto in ARCHITECTURE_NOTES.md, sezione 12.
