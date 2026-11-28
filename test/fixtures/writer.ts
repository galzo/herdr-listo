// One parallel writer for boardRepository.test.ts: adds task "W<n>" to board "race".
import { BoardRepository } from "../../src/storage/boardRepository.ts";
import { addTask } from "../../src/domain/operations.ts";

const [dir, n] = process.argv.slice(2) as [string, string];
const repo = new BoardRepository(dir, { waitMs: 30_000 });
const r = await repo.update("race", (b) => addTask(b, { id: `W${n}`, title: `writer ${n}` }));
if (!r.ok) {
  console.error(r.error);
  process.exit(1);
}
