// Which folder-watch batches matter to the views. Pure, so Node tests can run it.

/** True when a batch touched a board or bindings file (`*.json`, not in archive/), or is the
 *  folder itself (Herdr's "refresh everything"). The lock folder and temp files don't count. */
export function isRelevant(paths: string[], dir: string): boolean {
  return paths.some((p) => p === dir || p === `${dir}/` || (p.endsWith(".json") && !p.includes("/archive/")));
}
