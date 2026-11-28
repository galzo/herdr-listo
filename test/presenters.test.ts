// The CLI's text helpers: clip, progressBar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clip } from "../src/cli/presenters/resultLine.ts";
import { progressBar } from "../src/cli/presenters/boardText.ts";

test("clip: one line, at most max chars, … when cut", () => {
  const cases: [string, number | undefined, string][] = [
    ["short", undefined, "short"],
    ["  spaced\n\tout  text ", undefined, "spaced out text"],
    ["x".repeat(60), undefined, "x".repeat(60)],
    ["x".repeat(61), undefined, `${"x".repeat(59)}…`],
    ["abcdef", 4, "abc…"],
  ];
  for (const [text, max, want] of cases) assert.equal(clip(text, max), want, JSON.stringify(text));
});

test("progressBar", () => {
  assert.equal(progressBar(4, 6), "▰▰▰▰▱▱");
  assert.equal(progressBar(0, 0), "");
  assert.equal(progressBar(1, 2), "▰▱");
  assert.equal(progressBar(5, 20), "▰▰▱▱▱▱");
});
