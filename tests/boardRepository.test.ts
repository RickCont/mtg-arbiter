import { expect, test, vi } from "vitest";
import { localBoardRepository } from "../src/adapters/storage/localBoardRepository.ts";
import { newBoard, setCommanderDamage, setPlayerCount } from "../src/domain/board.ts";

function memoryStorage() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
}

test("rilegge il board come è stato salvato", () => {
  const storage = memoryStorage();
  const board = setCommanderDamage(setPlayerCount(newBoard(), 5), { owner: 4, index: 0 }, 1, 9);
  expect(localBoardRepository(storage).load()).toBeNull();
  localBoardRepository(storage).save(board);
  expect(localBoardRepository(storage).load()).toEqual(board);
});

test("non usa le chiavi di phase.rs, che condivide lo stesso spazio", () => {
  const storage = memoryStorage();
  localBoardRepository(storage).save(newBoard());
  expect([...storage.data.keys()].filter((key) => key.startsWith("phase"))).toEqual([]);
});

test.each(["non è JSON", "null", "{}", '{"version":0,"board":{}}'])("ignora un salvataggio che non riconosce: %s", (text) => {
  const storage = memoryStorage();
  localBoardRepository(storage).save(newBoard());
  for (const key of storage.data.keys()) storage.data.set(key, text);
  expect(localBoardRepository(storage).load()).toBeNull();
});

test("se lo spazio è esaurito avvisa, senza interrompere l'app", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } };
  localBoardRepository(full).save(newBoard());
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
