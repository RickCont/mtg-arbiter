// Le carte da una foto: si controllano in un elenco, e quelle scelte vanno nel pool. Il lettore delle foto è finto
// e trova in ogni foto le righe decise dal test; il riconoscimento dei nomi usa il catalogo vero. Il lettore vero
// lo prova tests/phase/photo.test.ts.
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import type { TextLine } from "../../src/domain/cardRecognition.ts";
import { FAKE_SIMULATION, layoutProblems, PHONE, press, useBuilder, waiting, zone } from "./builderPage.ts";

const openBuilder = useBuilder(FAKE_SIMULATION);

/** Una foto qualsiasi: il lettore finto non la guarda. */
const PHOTO = { name: "tavolo.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) };

const line = (text: string, y: number, confidence = 0.95): TextLine => ({ text, confidence, box: { x: 100, y, width: 400, height: 30 } });

/** Il tavolo di una foto: due carte lette bene, una abilità che è anche il nome di una carta, un nome coperto, una regola. */
const TABLE = [
  line("Lightnlng Bolt", 300),
  line("Sol Ring", 100),
  line("Vigilance", 500),
  line("Destroy target creature.", 700),
  line("Divine Ve", 900),
];

const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

async function photograph(page: Page, lines: TextLine[]) {
  await page.evaluate((lines) => { window.control.lines = lines; }, lines);
  await page.getByRole("button", { name: "Da una foto" }).tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Dalla galleria" }).tap();
  await (await chooser).setFiles(PHOTO);
}

const found = (page: Page) => page.getByRole("list", { name: "Carte trovate nella foto" }).getByRole("button");
/** Le carte trovate, con un asterisco su quelle scelte. */
const foundCards = (page: Page) =>
  found(page).evaluateAll((buttons) => buttons.map((button) => `${button.querySelector("span")!.textContent}${button.ariaPressed === "true" ? "*" : ""}`));
const waitingCards = (page: Page) => waiting(page).locator("button:first-child").allTextContents();

test("le carte trovate si controllano, e quelle scelte vanno nel pool", async () => {
  const page = await openBuilder();
  await photograph(page, TABLE);
  await dialog(page, "Carte nella foto: 4").waitFor();
  // Dall'alto in basso nella foto. Quelle incerte hanno un punto interrogativo e non sono scelte.
  expect(await foundCards(page)).toEqual(["Sol Ring*", "Lightning Bolt*", "Vigilance ?", "Divine Verdict ?"]);
  expect(await found(page).nth(1).innerText()).toContain("letto: Lightnlng Bolt");
  expect(await layoutProblems(page)).toEqual([]);

  await found(page).nth(2).tap();
  await found(page).nth(0).tap();
  expect(await foundCards(page)).toEqual(["Sol Ring", "Lightning Bolt*", "Vigilance ?*", "Divine Verdict ?"]);
  await press(page, "Metti 2 carte nel pool");
  expect(await waitingCards(page)).toEqual(["Lightning Bolt", "Vigilance"]);
  await zone(page, "Battlefield").tap();
  await zone(page, "Battlefield").tap();
  expect(await zone(page, "Battlefield").cards()).toEqual(["Lightning Bolt", "Vigilance"]);
  await page.context().close();
});

test("con una zona scelta, le carte della foto vanno direttamente lì", async () => {
  const page = await openBuilder();
  await zone(page, "Battlefield").tap();
  await photograph(page, TABLE);
  await dialog(page, "Carte nella foto: 4").waitFor();
  await press(page, "Metti 2 carte in Battlefield di P1");
  expect(await zone(page, "Battlefield").cards()).toEqual(["Sol Ring", "Lightning Bolt"]);
  expect(await waitingCards(page)).toEqual([]);
  await page.context().close();
});

test("su ogni schermo l'elenco scorre dentro il riquadro, e il pulsante resta a portata", async () => {
  const many = Array.from({ length: 12 }, (_, i) => line(["Sol Ring", "Arcane Signet", "Command Tower"][i % 3]!, 100 * i));
  for (const viewport of [PHONE, { width: 750, height: 340 }, { width: 390, height: 844 }]) {
    const page = await openBuilder(viewport);
    // In verticale l'avviso di girare il telefono copre l'angolo in alto a sinistra, con il pulsante della foto: prima si chiude.
    if (viewport.height > viewport.width) await press(page, "Ok");
    await photograph(page, many);
    await dialog(page, "Carte nella foto: 12").waitFor();
    expect(await layoutProblems(page)).toEqual([]);
    await press(page, "Metti 12 carte nel pool");
    expect(await waitingCards(page)).toHaveLength(12);
    await page.context().close();
  }
});

test("una foto senza nomi leggibili lo dice", async () => {
  const page = await openBuilder();
  await photograph(page, [line("Destroy target creature.", 100), line("Illus. Mark Tedin", 200)]);
  expect(await dialog(page, "Nessuna carta trovata").getByRole("status").innerText()).toContain("più vicino, con più luce");
  expect(await layoutProblems(page)).toEqual([]);
  await press(page, "Chiudi");
  expect(await waitingCards(page)).toEqual([]);
  await page.context().close();
});

test("la lettura si può annullare", async () => {
  const page = await openBuilder();
  await page.evaluate(() => { window.control.gate = new Promise((resolve) => Object.assign(window, { release: resolve })); });
  await photograph(page, TABLE);
  const reading = dialog(page, "Lettura della foto");
  expect(await reading.getByRole("progressbar", { name: "Lettura in corso" }).isVisible()).toBe(true);
  await page.keyboard.press("Escape"); // un tocco di troppo non la interrompe
  expect(await reading.isVisible()).toBe(true);
  expect(await layoutProblems(page)).toEqual([]);
  await press(page, "Annulla");
  expect(await reading.isVisible()).toBe(false);
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  // Finita dopo l'annullamento, la lettura non riapre niente.
  await page.waitForTimeout(100);
  expect(await page.locator("dialog[open]").count()).toBe(0);
  expect(await waitingCards(page)).toEqual([]);
  await page.context().close();
});

test("se la lettura si blocca lo dice, e si può riprovare", async () => {
  const page = await openBuilder();
  await page.evaluate(() => { window.control.failure = "Memoria esaurita"; });
  await photograph(page, TABLE);
  expect(await dialog(page, "La foto non si è letta").getByRole("alert").innerText()).toBe("Memoria esaurita");
  await press(page, "Chiudi");
  await page.evaluate(() => { delete window.control.failure; });
  await photograph(page, TABLE); // anche la stessa foto
  await dialog(page, "Carte nella foto: 4").waitFor();
  await page.context().close();
});

test("la fotocamera si apre dentro l'app: si scatta, la foto si legge e la fotocamera si spegne", async () => {
  for (const viewport of [PHONE, { width: 750, height: 340 }]) {
    const page = await openBuilder(viewport);
    await page.evaluate((lines) => { window.control.lines = lines; window.control.photos = []; }, TABLE);
    await page.getByRole("button", { name: "Da una foto" }).tap();
    const camera = dialog(page, "Fotografa le carte");
    const preview = camera.getByLabel("Anteprima della fotocamera");
    await expect.poll(() => preview.evaluate((video: HTMLVideoElement) => video.videoWidth > 0 && !video.paused)).toBe(true);
    expect(await layoutProblems(page)).toEqual([]);

    await page.getByRole("button", { name: "Scatta" }).tap();
    await dialog(page, "Carte nella foto: 4").waitFor();
    const [photo] = await page.evaluate(() => window.control.photos);
    expect(photo!.type).toMatch(/^image\//);
    expect(photo!.size).toBeGreaterThan(1000);
    await expect(camera.count()).resolves.toBe(0);
    await page.context().close();
  }
});

test("senza il permesso della fotocamera lo dice, e la foto si sceglie dalla galleria", async () => {
  const page = await openBuilder(PHONE, undefined, (page) => page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("negato", "NotAllowedError"));
  }));
  await page.evaluate((lines) => { window.control.lines = lines; }, TABLE);
  await page.getByRole("button", { name: "Da una foto" }).tap();
  const camera = dialog(page, "Fotografa le carte");
  await expect(camera.getByRole("alert").textContent()).resolves.toContain("non ha il permesso");
  await expect(page.getByRole("button", { name: "Scatta" }).count()).resolves.toBe(0);
  expect(await layoutProblems(page)).toEqual([]);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Dalla galleria" }).tap();
  await (await chooser).setFiles(PHOTO);
  await dialog(page, "Carte nella foto: 4").waitFor();
});

test("se Android chiude l'app mentre si sceglie una foto dalla galleria, alla riapertura lo dice", async () => {
  const page = await openBuilder();
  await page.getByRole("button", { name: "Da una foto" }).tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Dalla galleria" }).tap();
  await chooser; // e la foto non arriva mai: la pagina riparte
  await page.reload();
  const lost = dialog(page, "La foto non si è letta");
  await expect(lost.getByRole("alert").textContent()).resolves.toContain("Android ha chiuso l'app");
  await press(page, "Chiudi");
  // Solo alla prima riapertura.
  await page.reload();
  await page.locator("aside input[type=search]:enabled").waitFor();
  await expect(lost.count()).resolves.toBe(0);
});

test("nell'app Android la fotocamera è quella nativa: arrivano le righe lette, e si controllano come sempre", async () => {
  const page = await openBuilder(PHONE, undefined, (page) => page.addInitScript(() => {
    const answers: object[] = [];
    const channel = {
      onmessage: null as ((event: { data: string }) => void) | null,
      postMessage: (message: string) => {
        if (message === "camera") setTimeout(() => channel.onmessage?.({ data: JSON.stringify(answers.shift()) }), 0);
      },
    };
    Object.assign(window, { arbiterAndroid: channel, answers });
  }));
  const scan = async (answer: object) => {
    await page.evaluate((answer) => { (window as unknown as { answers: object[] }).answers.push(answer); }, answer);
    await page.getByRole("button", { name: "Da una foto" }).tap();
  };

  await scan({ closed: true });
  await scan({ error: "La fotocamera non parte" });
  expect(await dialog(page, "La foto non si è letta").getByRole("alert").innerText()).toBe("La fotocamera non parte");
  await press(page, "Chiudi");

  await scan({ lines: TABLE });
  await dialog(page, "Carte nella foto: 4").waitFor();
  expect(await foundCards(page)).toEqual(["Sol Ring*", "Lightning Bolt*", "Vigilance ?", "Divine Verdict ?"]);
  await press(page, "Metti 2 carte nel pool");
  expect(await waitingCards(page)).toEqual(["Sol Ring", "Lightning Bolt"]);
  await page.context().close();
});
