// Reading the files in the boards folder, from their text: a board file and bindings.json. The
// CLI's storage and the mod each read the text their own way, then both call these, so a file
// the CLI refuses is refused (with the same reason) by the panel too.
// Pure: no fs, no Node, no Herdr.
import { type Board, type Bindings, type Result, err, isPlainObject, validateBindings } from "./model.ts";
import { migrateBoard } from "./migrations.ts";
import { boardProgress } from "./boardSummary.ts";

/** One board in a list of boards (`board list`, the panel's picker). */
export interface BoardListing {
  id: string;
  title: string;
  done: number;
  total: number;
}

export function listingOf(board: Board): BoardListing {
  return { id: board.id, title: board.title, ...boardProgress(board) };
}

/** The text of `<expectedId>.json` → the board, migrated, validated and repaired. Errors carry a
 *  code where callers word them differently: "not-json" (the error is just "not valid JSON") and
 *  "wrong-id" (the file's id isn't its name); other errors are the validator's reason. */
export function parseBoard(text: string, expectedId: string): Result<Board> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return err("not valid JSON", "not-json");
  }
  const r = migrateBoard(raw);
  if (!r.ok) return r;
  if (r.value.id !== expectedId) return err(`board file ${expectedId}.json says its id is "${r.value.id}"`, "wrong-id");
  return r;
}

/** The text of bindings.json → the bindings (bad entries dropped), or null when the file is damaged
 *  (not JSON, or not a JSON object). */
export function parseBindings(text: string): Bindings | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  return isPlainObject(raw) ? validateBindings(raw) : null;
}
