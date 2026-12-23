// Una foto finta di un tavolo da gioco, disegnata nel browser: carte vere, dritte, storte e capovolte come quelle
// degli avversari, con il tipo e le regole al loro posto. Serve a provare il lettore vero senza foto altrui nel repository.
import type { Page } from "playwright-core";

export interface TableCard {
  readonly name: string;
  readonly type: string;
  readonly rules: readonly string[];
  /** Il centro della carta, in pixel. */
  readonly x: number;
  readonly y: number;
  /** In gradi: 180 è una carta dell'avversario, dall'altra parte del tavolo. */
  readonly angle: number;
}

/** La foto, in JPEG come quelle dei telefoni. */
export async function tablePhoto(page: Page, cards: readonly TableCard[], width = 4032, height = 3024): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ cards, width, height }) => {
    const canvas = new OffscreenCanvas(width, height);
    const c = canvas.getContext("2d")!;
    // Il legno del tavolo, con venature sempre uguali: la foto è la stessa a ogni prova.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.fillStyle = "#9b6a3c";
    c.fillRect(0, 0, width, height);
    for (let i = 0; i < 400; i++) {
      c.strokeStyle = `rgba(70, 35, 10, ${0.05 + random() * 0.15})`;
      c.lineWidth = 1 + random() * 3;
      const y = random() * height;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(width / 3, y + (random() - 0.5) * 60, (2 * width) / 3, y + (random() - 0.5) * 60, width, y + (random() - 0.5) * 40);
      c.stroke();
    }
    /** Il testo su una riga larga `room`: si stringe, come sulle carte vere, se non ci sta. */
    const write = (text: string, x: number, y: number, size: number, room: number, weight = "") => {
      let px = size;
      do c.font = `${weight} ${px--}px Georgia, "Times New Roman", serif`; while (c.measureText(text).width > room && px > 8);
      c.fillText(text, x, y);
    };
    for (const card of cards) {
      c.save();
      c.translate(card.x, card.y);
      c.rotate((card.angle * Math.PI) / 180);
      c.shadowColor = "rgba(0, 0, 0, 0.35)";
      c.shadowBlur = 12;
      c.fillStyle = "#151515";
      c.beginPath();
      c.roundRect(-180, -250, 360, 500, 16);
      c.fill();
      c.shadowColor = "transparent";
      c.fillStyle = "#c9c1ae";
      c.fillRect(-166, -236, 332, 472);
      c.fillStyle = "#eee7d6";
      c.fillRect(-158, -228, 316, 40);
      c.fillStyle = "#4d6a8c";
      c.fillRect(-152, -182, 304, 218);
      c.fillStyle = "#eee7d6";
      c.fillRect(-158, 42, 316, 34);
      c.fillStyle = "#f3eee2";
      c.fillRect(-152, 82, 304, 140);
      c.fillStyle = "#111";
      write(card.name, -146, -199, 26, 292, "bold");
      write(card.type, -146, 66, 20, 292);
      card.rules.forEach((line, i) => write(line, -142, 108 + i * 24, 18, 284));
      c.restore();
    }
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }, { cards, width, height });
  return Buffer.from(base64, "base64");
}
