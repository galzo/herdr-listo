// Removes the bindings of Herdr tabs that were closed. Pure (time, sleeping and the unbind command
// are passed in), so Node tests drive it with a fake clock.
//
// The panel calls `observe(gone)` whenever it looks (each redraw, each reload) with the bound tabs
// that aren't open right now. A tab is first only noted ("missing since t"); if it shows up again it
// is dropped (Herdr's tab list flickered). Only a tab still missing after `graceMs` is unbound.
// One background loop (`run`) does the unbinding: it sleeps until poked, then works until nothing is
// noted, sleeping until the next note is due and asking the panel to look again (`recheck`) first.
// A poke while it's busy can't be lost: notes live in the map, and the loop drains the map before it
// sleeps again. A failed unbind is set aside and re-armed only by a later `observe` (activity), so
// a missing CLI never makes it spin.
import { NO_BOARD } from "../../../shared/names.ts";

/** Whether `board tab unbind --tab <id>` left the tab unbound: it worked, or the tab already had no
 *  board (the CLI's NO_BOARD error). */
export function unbindSucceeded(r: { code: number; stderr: string }): boolean {
  return r.code === 0 || r.stderr.includes(NO_BOARD);
}

export interface ForgetDeps {
  graceMs: number;
  now(): number;
  /** Runs `board tab unbind --tab <id>`; true when done or the tab already has no board. */
  unbind(id: string): Promise<boolean>;
  /** Asks the panel to look again: it calls observe() with fresh facts and returns true, or returns
   *  false when it can't tell (Herdr still loading), and then nothing is unbound yet. */
  recheck(): boolean;
}

export class ForgetQueue {
  readonly deps: ForgetDeps;
  /** Noted tabs: id → when first seen missing. */
  readonly missingSince = new Map<string, number>();
  /** Failed unbinds, waiting for the next observe() to re-arm them. */
  readonly failed = new Set<string>();
  /** Unbound already: ignored while the panel's (slightly older) bindings still list them. */
  readonly done = new Set<string>();
  private wakeFn: (() => void) | null = null;
  private pending = false;

  constructor(deps: ForgetDeps) {
    this.deps = deps;
  }

  /** The bound tabs that aren't open right now. */
  observe(gone: string[]): void {
    const now = this.deps.now();
    const g = new Set(gone);
    for (const id of [...this.missingSince.keys()]) if (!g.has(id)) this.missingSince.delete(id);
    for (const id of [...this.failed]) if (!g.has(id)) this.failed.delete(id);
    for (const id of [...this.done]) if (!g.has(id)) this.done.delete(id);
    let added = false;
    for (const id of g) {
      if (this.missingSince.has(id) || this.done.has(id)) continue;
      this.failed.delete(id);
      this.missingSince.set(id, now);
      added = true;
    }
    if (added) this.poke();
  }

  private poke(): void {
    if (this.wakeFn) {
      const w = this.wakeFn;
      this.wakeFn = null;
      w();
    } else this.pending = true;
  }

  /** The background loop; `sleep` comes from the caller's task context. Never returns. */
  async run(sleep: (ms: number) => Promise<void>): Promise<never> {
    for (;;) {
      if (!this.pending) await new Promise<void>((r) => (this.wakeFn = r));
      this.pending = false;
      await this.drain(sleep);
    }
  }

  /** Works until nothing is noted. Exposed for tests. */
  async drain(sleep: (ms: number) => Promise<void>): Promise<void> {
    while (this.missingSince.size > 0) {
      const now = this.deps.now();
      const due = [...this.missingSince].filter(([, t]) => now - t >= this.deps.graceMs).map(([id]) => id);
      for (const id of due) {
        if (!this.missingSince.has(id)) continue; // reappeared meanwhile
        const ok = await this.deps.unbind(id);
        this.missingSince.delete(id);
        (ok ? this.done : this.failed).add(id);
      }
      if (this.missingSince.size === 0) break;
      const nextAt = Math.min(...this.missingSince.values()) + this.deps.graceMs;
      await sleep(Math.max(0, nextAt - this.deps.now()));
      if (!this.deps.recheck()) {
        const t = this.deps.now(); // can't tell right now: start the grace period over
        for (const id of this.missingSince.keys()) this.missingSince.set(id, t);
      }
    }
  }
}
