// One-line errors (+ the board list when no board could be selected).
import type { BoardListing } from "../../domain/boardFile.ts";

export function errorText(message: string, boards?: BoardListing[]): string {
  const head = `✗ ${message}`;
  if (!boards) return head;
  if (boards.length === 0) return `${head}\n  no boards yet: board create <board-id> "title"`;
  return `${head}\n  boards: ${boards.map((b) => b.id).join(", ")}`;
}
