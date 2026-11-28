// Reads board + bindings JSON (never writes them: every change goes through the `board` CLI).
// The CLI replaces files atomically, so a read always sees a whole file. The text → board and
// bindings rules are the CLI's own (domain/boardFile.ts); this file only does the reading.
import { appHome, readTextFile } from "herdr";
import { readdir, mkdir } from "fs/promises";
import type { Board, Bindings } from "../../domain/model.ts";
import { type BoardListing, listingOf, parseBindings, parseBoard } from "../../domain/boardFile.ts";
import { isRelevant as relevantIn } from "./logic/relevance.ts";

export const boardsDir = (): string => `${appHome()}/data/boards`;

export interface Snapshot {
  boards: Map<string, Board>;
  /** Board files that failed to load: id → one-line reason. */
  errors: Map<string, string>;
  bindings: Bindings;
  listing: BoardListing[];
}

export const emptySnapshot = (): Snapshot => ({ boards: new Map(), errors: new Map(), bindings: {}, listing: [] });

/** Makes sure the folder exists, so it can be watched before the first board is created. */
export async function ensureDir(): Promise<void> {
  try {
    await mkdir(boardsDir(), { recursive: true });
  } catch {
    // watching will fail and be retried; nothing else to do
  }
}

export async function loadSnapshot(): Promise<Snapshot> {
  const dir = boardsDir();
  const snap = emptySnapshot();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return snap;
  }
  for (const name of names.sort()) {
    if (!name.endsWith(".json")) continue;
    const text = await readTextFile(`${dir}/${name}`).catch(() => null);
    if (text === null) continue;
    if (name === "bindings.json") {
      snap.bindings = await readBindings(dir, text);
      continue;
    }
    const id = name.slice(0, -5);
    const r = parseBoard(text, id);
    if (!r.ok) snap.errors.set(id, r.error);
    else if (!r.value.archived) {
      snap.boards.set(id, r.value);
      snap.listing.push(listingOf(r.value));
    }
  }
  return snap;
}

/** bindings.json, or (damaged) its backup bindings.json.1, or none; like the CLI's reads. */
async function readBindings(dir: string, text: string): Promise<Bindings> {
  const parsed = parseBindings(text);
  if (parsed) return parsed;
  const backup = await readTextFile(`${dir}/bindings.json.1`).catch(() => null);
  return (backup === null ? null : parseBindings(backup)) ?? {};
}

/** Whether a watch batch touched anything we show (not just the lock folder or a temp file). */
export const isRelevant = (paths: string[]): boolean => relevantIn(paths, boardsDir());
