import assert from "node:assert/strict";
import type { Result } from "../src/domain/model.ts";

/** Unwraps an ok Result or fails the test with its error. */
export function must<T>(r: Result<T>): T {
  if (!r.ok) assert.fail(`expected ok, got error: ${r.error}`);
  return r.value;
}

/** Asserts a Result is an error matching `re`. */
export function fails(r: Result<unknown>, re: RegExp): void {
  assert.equal(r.ok, false, "expected an error");
  if (!r.ok) assert.match(r.error, re);
}
